// Lightweight HTTP health server for Render web services.

import http, { type Server } from 'node:http';
import { Config } from './config';
import { Logger } from './logger';
import { getTursoClient } from '../integration/turso/turso-client';

const log = Logger('health');

function inspectTursoUrl(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) return { present: false };
  const info: Record<string, unknown> = { present: true, length: trimmed.length };
  try {
    const url = new URL(trimmed);
    info.protocol = url.protocol;
    info.hostname = url.hostname;
    info.port = url.port || null;
    info.pathname = url.pathname;
    info.hasQuery = Boolean(url.search);
    info.hasCredentials = Boolean(url.username || url.password);
  } catch {
    info.parseable = false;
    info.schemePrefix = trimmed.split(':')[0].slice(0, 30);
    info.hasSchemeSeparator = trimmed.includes('://');
  }
  return info;
}

export interface HealthServer {
  server: Server;
  port: number;
  close(): Promise<void>;
}

export async function startHealthServer(port: number): Promise<HealthServer> {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/')) {
      const body = JSON.stringify({
        status: 'ok',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        commit: process.env.RENDER_GIT_COMMIT ?? null,
        node: process.version,
      });
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(body);
      return;
    }

    if (req.method === 'GET' && pathname === '/health/turso') {
      void (async () => {
        const startedAt = Date.now();
        try {
          const cfg = Config.load();
          if (!cfg.turso.url.trim()) {
            throw new Error('TURSO_DATABASE_URL is missing');
          }
          await getTursoClient(cfg).execute('SELECT 1 AS ok');
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              status: 'ok',
              commit: process.env.RENDER_GIT_COMMIT ?? null,
              latencyMs: Date.now() - startedAt,
            }),
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          res.writeHead(503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(
            JSON.stringify({
              status: 'error',
              commit: process.env.RENDER_GIT_COMMIT ?? null,
              latencyMs: Date.now() - startedAt,
              error: message,
              tursoUrl: inspectTursoUrl(process.env.TURSO_DATABASE_URL ?? ''),
            }),
          );
        }
      })();
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'not found' }));
  });

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => reject(err);
    server.once('error', onError);
    server.listen(port, '0.0.0.0', () => {
      server.off('error', onError);
      resolve();
    });
  });

  const address = server.address();
  const boundPort =
    typeof address === 'object' && address !== null ? address.port : port;
  log.info('health server listening on port %d', boundPort);

  return {
    server,
    port: boundPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
