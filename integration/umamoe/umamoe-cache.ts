// Circle response cache: in-memory for speed, mirrored to Turso for restarts,
// with Turso as the fallback when uma.moe is unavailable or memory is missing.

import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { readCacheEntry, writeCacheEntry, type CacheEntry } from '../turso/cache-store';
import { hasTursoConfig } from '../turso/turso-client';
import { UmamoeClient, type CircleResponse } from './umamoe-client';

const log = Logger('umamoe-cache');

interface MemoryCircleEntry {
  value: CircleResponse;
  expiresAtMs: number;
}

const memoryCache = new Map<string, MemoryCircleEntry>();

export interface FetchCachedCircleOptions {
  /** Override the live uma.moe loader (used by tests or custom transports). */
  load?: (cfg: AppConfig, circleId: string) => Promise<CircleResponse>;
  /** Override the current clock in epoch ms (used by tests). */
  now?: () => number;
}

export function umamoeCircleCacheKey(circleId: string): string {
  const normalized = circleId.trim();
  if (!normalized) throw new Error('circleId is required');
  return `umamoe:circle:${normalized}`;
}

export function clearUmamoeMemoryCache(): void {
  memoryCache.clear();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isCircleResponse(value: unknown): value is CircleResponse {
  if (!isRecord(value) || !isRecord(value.circle)) return false;
  return (
    Array.isArray(value.members) &&
    (typeof value.circle.circle_id === 'number' ||
      typeof value.circle.circle_id === 'string') &&
    typeof value.circle.name === 'string'
  );
}

function isFresh(expiresAt: string | null, nowMs: number, ttlMs: number): boolean {
  if (ttlMs <= 0 || !expiresAt) return false;
  const expiresMs = Date.parse(expiresAt);
  return Number.isFinite(expiresMs) && nowMs < expiresMs;
}

export async function fetchCachedCircle(
  cfg: AppConfig,
  circleId: string = cfg.umaMoe.circleId,
  options: FetchCachedCircleOptions = {},
): Promise<CircleResponse> {
  const normalizedId = circleId.trim();
  if (!normalizedId) throw new Error('circleId is required');

  const nowMs = options.now ? options.now() : Date.now();
  const ttlMs = Math.max(0, cfg.umaMoe.cacheTtlMs);
  const cacheKey = umamoeCircleCacheKey(normalizedId);
  const memory = memoryCache.get(cacheKey);

  if (ttlMs > 0 && memory && nowMs < memory.expiresAtMs) {
    return memory.value;
  }

  let tursoEntry: CacheEntry<CircleResponse> | null = null;
  if (hasTursoConfig(cfg)) {
    try {
      tursoEntry = await readCacheEntry<CircleResponse>(cfg, cacheKey);
    } catch (err) {
      log.warn(`Turso cache read for ${cacheKey} failed; using live uma.moe:`, err);
    }
  }

  let staleTurso: CircleResponse | null = null;
  if (tursoEntry) {
    if (isCircleResponse(tursoEntry.value)) {
      if (isFresh(tursoEntry.expiresAt, nowMs, ttlMs)) {
        const expiresMs = Date.parse(tursoEntry.expiresAt!);
        memoryCache.set(cacheKey, { value: tursoEntry.value, expiresAtMs: expiresMs });
        return tursoEntry.value;
      }
      staleTurso = tursoEntry.value;
    } else {
      log.warn(`Ignoring invalid cached uma.moe circle payload for ${cacheKey}`);
    }
  }

  try {
    const load =
      options.load ??
      ((config: AppConfig, id: string) =>
        new UmamoeClient(config).fetchCircle(id));
    const value = await load(cfg, normalizedId);
    if (!isCircleResponse(value)) {
      throw new Error('uma.moe returned an invalid circle payload');
    }

    if (ttlMs > 0) {
      const expiresAtMs = nowMs + ttlMs;
      memoryCache.set(cacheKey, { value, expiresAtMs });
      if (hasTursoConfig(cfg)) {
        try {
          await writeCacheEntry(cfg, cacheKey, value, {
            updatedAt: new Date(nowMs).toISOString(),
            expiresAt: new Date(expiresAtMs).toISOString(),
          });
        } catch (err) {
          log.warn(`Turso cache mirror for ${cacheKey} failed:`, err);
        }
      }
    }
    return value;
  } catch (err) {
    if (staleTurso) {
      log.warn(`uma.moe fetch for ${cacheKey} failed; using stale Turso cache:`, err);
      return staleTurso;
    }
    if (memory && ttlMs > 0) {
      log.warn(`uma.moe fetch for ${cacheKey} failed; using stale memory cache:`, err);
      return memory.value;
    }
    throw err;
  }
}
