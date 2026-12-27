// Turso (libSQL) client factory shared by stores. Reads TURSO_DATABASE_URL and
// TURSO_AUTH_TOKEN from AppConfig; lazily creates and caches one client.

import { createClient, type Client } from '@libsql/client';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { tursoFetch } from './turso-fetch';

const log = Logger('turso');
const clients = new WeakMap<AppConfig, Client>();

export function hasTursoConfig(cfg: AppConfig): boolean {
  return Boolean(cfg.turso.url.trim());
}

export function createTursoClient(cfg: AppConfig): Client {
  const url = cfg.turso.url.trim();
  const authToken = cfg.turso.authToken.trim();
  if (!url) throw new Error('TURSO_DATABASE_URL is missing');

  return createClient({
    url,
    authToken: authToken || undefined,
    // Avoid Render's global fetch/undici; use node:https forced to IPv4.
    fetch: tursoFetch,
  });
}

/** Return the shared client for this config, creating it on first use. */
export function getTursoClient(cfg: AppConfig): Client {
  const existing = clients.get(cfg);
  if (existing) return existing;

  const client = createTursoClient(cfg);
  clients.set(cfg, client);
  return client;
}

export async function closeTursoClient(cfg: AppConfig): Promise<void> {
  const existing = clients.get(cfg);
  if (!existing) return;

  clients.delete(cfg);
  try {
    existing.close();
  } catch (err) {
    log.warn('failed to close Turso client:', err);
  }
}
