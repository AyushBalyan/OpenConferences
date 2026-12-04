import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { getConfig } from '@openconferences/config/env';
import { runWithRequestMetrics, type RequestMetrics } from '@openconferences/db';

/**
 * The Server-Timing value for one request: how long it waited for database
 * connections, how long it spent in transactions and how many it opened, and
 * the whole time on the server. Browsers show it in their network panel.
 */
export function serverTimingValue(metrics: RequestMetrics, totalMs: number): string {
  const ms = (value: number) => (Math.round(value * 10) / 10).toString();
  return [
    `conn;dur=${ms(metrics.waitMs)};desc="waiting for a connection"`,
    `db;dur=${ms(metrics.dbMs)};desc="${metrics.transactions} transactions"`,
    `app;dur=${ms(totalMs)}`,
  ].join(', ');
}

/**
 * Measures each request and reports it in a Server-Timing header. The header
 * carries durations and a count, never anything about the data. Web origins
 * that may call the API may also read the timings from script.
 */
export function serverTiming(allowedOrigins: ReadonlyArray<string>) {
  const allowed = new Set(allowedOrigins);
  return (request: Request, response: Response, next: NextFunction): void => {
    const started = performance.now();
    runWithRequestMetrics((metrics) => {
      const writeHead = response.writeHead;
      // Headers are written once, when the response starts: the last moment the total is known.
      response.writeHead = function patched(this: Response, ...args: unknown[]) {
        if (!response.headersSent) {
          response.setHeader(
            'Server-Timing',
            serverTimingValue(metrics, performance.now() - started),
          );
          const origin = request.headers.origin;
          if (origin && allowed.has(origin)) response.setHeader('Timing-Allow-Origin', origin);
        }
        return (writeHead as (...rest: unknown[]) => Response).apply(this, args);
      } as typeof response.writeHead;
      next();
    });
  };
}

/** The same, as a module middleware, so it runs in the tests' application too. */
@Injectable()
export class ServerTimingMiddleware implements NestMiddleware {
  private readonly measure = serverTiming(getConfig().api.corsOrigins);

  use(request: Request, response: Response, next: NextFunction): void {
    this.measure(request, response, next);
  }
}
