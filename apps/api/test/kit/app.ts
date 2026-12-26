import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import { getConfig } from '@openconferences/config/env';
import { AppModule } from '../../src/app.module.ts';
import { ProblemExceptionFilter } from '../../src/common/filters/problem-exception.filter.ts';

/** Starts the whole API the way the integration tests expect it: silent logs,
 * the problem-details error filter and the configured base path. */
export async function bootTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [LoggerModule.forRoot({ pinoHttp: { level: 'silent' } }), AppModule],
    providers: [{ provide: APP_FILTER, useClass: ProblemExceptionFilter }],
  }).compile();

  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix(getConfig().api.basePath.replace(/^\//, ''));
  await app.init();
  return app;
}
