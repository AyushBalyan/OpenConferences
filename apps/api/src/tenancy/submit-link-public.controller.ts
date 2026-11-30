import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpException,
  Inject,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type Redis from 'ioredis';
import { createHash } from 'node:crypto';
import { getConfig } from '@openconferences/config/env';
import { authorJoinTokenSchema, type PublicSubmitLink } from '@openconferences/schemas';
import { REDIS_CLIENT } from '../redis/redis.module';
import { ConferenceService } from './conference.service';

/**
 * The one thing about a conference that can be read without signing in: what
 * the page behind its submit link shows. It follows the same rules as the
 * public reviewer-invitation routes: only the web app's own origin, a limit
 * per address and per link, and nothing cached.
 */
@Controller('conferences/submit-link/public')
export class SubmitLinkPublicController {
  constructor(
    private readonly conferences: ConferenceService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private async count(key: string): Promise<number> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const counted = await Promise.race([
        this.redis.eval(
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
          1,
          key,
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('unavailable')), 750);
        }),
      ]);
      return Number(counted);
    } catch {
      throw new ServiceUnavailableException(
        'Submit links are temporarily unavailable. Please try again.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async protect(req: Request, res: Response, token: string): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const origin = req.headers.origin;
    if (origin && origin !== new URL(getConfig().webUrl).origin)
      throw new ForbiddenException('Request origin is not allowed');
    // Only digests go into limiter keys, so a link never appears in Redis.
    for (const [kind, value, limit] of [
      ['ip', req.ip ?? 'unknown', 60],
      ['token', token, 30],
    ] as const) {
      const digest = createHash('sha256').update(value).digest('hex');
      if ((await this.count(`submit-link-public:${kind}:${digest}`)) > limit) {
        res.setHeader('Retry-After', '60');
        throw new HttpException('Too many requests. Please try again shortly.', 429);
      }
    }
  }

  @Post()
  @HttpCode(200)
  async read(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicSubmitLink> {
    const input = authorJoinTokenSchema.safeParse(body);
    if (!input.success) throw new BadRequestException('Invalid submit link');
    await this.protect(req, res, input.data.token);
    return this.conferences.publicSubmitLink(input.data.token);
  }
}
