import { describe, expect, it } from 'vitest';
import { serverTimingValue } from './server-timing';

describe('serverTimingValue', () => {
  it('reports the wait, the time in transactions with their count, and the total', () => {
    expect(serverTimingValue({ transactions: 5, waitMs: 12.34, dbMs: 80.06 }, 101.449)).toBe(
      'conn;dur=12.3;desc="waiting for a connection", db;dur=80.1;desc="5 transactions", app;dur=101.4',
    );
  });

  it('reports a request that never touched the database', () => {
    expect(serverTimingValue({ transactions: 0, waitMs: 0, dbMs: 0 }, 1)).toBe(
      'conn;dur=0;desc="waiting for a connection", db;dur=0;desc="0 transactions", app;dur=1',
    );
  });
});

describe('serverTiming middleware', () => {
  const app = async () => {
    const { createServer } = await import('node:http');
    const { default: request } = await import('supertest');
    const { currentRequestMetrics } = await import('@openconferences/db');
    const { serverTiming } = await import('./server-timing');
    const measure = serverTiming(['https://app.example.org']);
    const server = createServer((incoming, outgoing) => {
      measure(incoming as never, outgoing as never, () => {
        const metrics = currentRequestMetrics()!;
        metrics.transactions += 2;
        metrics.waitMs += 3;
        metrics.dbMs += 7;
        outgoing.setHeader('Content-Type', 'application/json');
        outgoing.end('{"ok":true}');
      });
    });
    return request(server);
  };

  it('adds the timings of what the request did', async () => {
    const response = await (await app()).get('/work').expect(200);
    expect(response.headers['server-timing']).toMatch(
      /^conn;dur=3;desc="waiting for a connection", db;dur=7;desc="2 transactions", app;dur=[\d.]+$/,
    );
  });

  it('lets an allowed web origin read them, and nobody else', async () => {
    const client = await app();
    const allowed = await client.get('/work').set('Origin', 'https://app.example.org');
    expect(allowed.headers['timing-allow-origin']).toBe('https://app.example.org');
    const other = await client.get('/work').set('Origin', 'https://elsewhere.example.org');
    expect(other.headers['timing-allow-origin']).toBeUndefined();
    expect((await client.get('/work')).headers['timing-allow-origin']).toBeUndefined();
  });
});
