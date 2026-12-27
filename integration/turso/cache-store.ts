// Turso-backed persistent cache entries shared by runtime caches.
// Keys are namespaced strings (for example `umamoe:circle:974470619`).

import type { Row } from '@libsql/client';
import type { AppConfig } from '../../app-runtime/config';
import { ensureTursoSchema } from './turso-schema';
import { getTursoClient } from './turso-client';

export interface CacheEntry<T> {
  key: string;
  value: T;
  updatedAt: string;
  expiresAt: string | null;
}

export interface WriteCacheEntryOptions {
  updatedAt?: string;
  expiresAt?: string | null;
}

function normalizeCacheKey(cacheKey: string): string {
  const key = cacheKey.trim();
  if (!key) throw new Error('cacheKey is required');
  return key;
}

async function readyClient(cfg: AppConfig) {
  const client = getTursoClient(cfg);
  await ensureTursoSchema(client);
  return client;
}

function rowToEntry<T>(row: Row): CacheEntry<T> {
  const raw = String(row.value_json);
  let value: T;
  try {
    value = JSON.parse(raw) as T;
  } catch (err) {
    throw new Error(`Invalid cached JSON for key ${String(row.cache_key)}: ${String(err)}`);
  }
  return {
    key: String(row.cache_key),
    value,
    updatedAt: String(row.updated_at),
    expiresAt: row.expires_at === null || row.expires_at === undefined
      ? null
      : String(row.expires_at),
  };
}

export async function readCacheEntry<T>(
  cfg: AppConfig,
  cacheKey: string,
): Promise<CacheEntry<T> | null> {
  const key = normalizeCacheKey(cacheKey);
  const client = await readyClient(cfg);
  const result = await client.execute({
    sql: `SELECT cache_key, value_json, updated_at, expires_at
          FROM cache_entries
          WHERE cache_key = ?
          LIMIT 1`,
    args: [key],
  });
  const row = result.rows[0];
  return row ? rowToEntry<T>(row) : null;
}

export async function writeCacheEntry<T>(
  cfg: AppConfig,
  cacheKey: string,
  value: T,
  options: WriteCacheEntryOptions = {},
): Promise<void> {
  const key = normalizeCacheKey(cacheKey);
  const serialized = JSON.stringify(value);
  if (serialized === undefined) {
    throw new Error(`Cache value for ${key} is not JSON-serializable`);
  }

  const client = await readyClient(cfg);
  const updatedAt = options.updatedAt ?? new Date().toISOString();
  const expiresAt = options.expiresAt ?? null;
  await client.execute({
    sql: `INSERT INTO cache_entries (cache_key, value_json, updated_at, expires_at)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(cache_key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_at = excluded.updated_at,
            expires_at = excluded.expires_at`,
    args: [key, serialized, updatedAt, expiresAt],
  });
}

export async function deleteCacheEntry(
  cfg: AppConfig,
  cacheKey: string,
): Promise<boolean> {
  const key = normalizeCacheKey(cacheKey);
  const client = await readyClient(cfg);
  const result = await client.execute({
    sql: `DELETE FROM cache_entries WHERE cache_key = ?`,
    args: [key],
  });
  return Number(result.rowsAffected) > 0;
}
