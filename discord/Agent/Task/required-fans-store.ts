// Persistent per-circle required monthly fan goal shared by all active members.

import type { AppConfig } from '../../../app-runtime/config';
import { Logger } from '../../../app-runtime/logger';
import { readCacheEntry, writeCacheEntry } from '../../../integration/turso/cache-store';
import { hasTursoConfig } from '../../../integration/turso/turso-client';

const log = Logger('required-fans');

export const DEFAULT_REQUIRED_FANS = 150_000_000;

export interface RequiredFansGoal {
  circleId: string;
  requiredFans: number;
  updatedAt: string;
  updatedBy: string | null;
}

export function requiredFansCacheKey(circleId: string): string {
  const normalized = circleId.trim();
  if (!normalized) throw new Error('circleId is required');
  return `required-fans:${normalized}`;
}

export function normalizeRequiredFans(value: number): number {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
    throw new Error('required fans must be a positive integer');
  }
  return value;
}

function parseGoal(value: unknown, circleId: string): RequiredFansGoal | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Partial<RequiredFansGoal>;
  if (
    typeof parsed.requiredFans !== 'number' ||
    !Number.isFinite(parsed.requiredFans) ||
    !Number.isInteger(parsed.requiredFans) ||
    parsed.requiredFans <= 0
  ) {
    return null;
  }
  return {
    circleId: typeof parsed.circleId === 'string' ? parsed.circleId : circleId,
    requiredFans: parsed.requiredFans,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null,
  };
}

function defaultGoal(cfg: AppConfig): RequiredFansGoal {
  return {
    circleId: cfg.umaMoe.circleId,
    requiredFans: DEFAULT_REQUIRED_FANS,
    updatedAt: '',
    updatedBy: null,
  };
}

export async function readRequiredFansGoal(cfg: AppConfig): Promise<RequiredFansGoal> {
  if (!hasTursoConfig(cfg)) return defaultGoal(cfg);

  try {
    const key = requiredFansCacheKey(cfg.umaMoe.circleId);
    const entry = await readCacheEntry<unknown>(cfg, key);
    if (!entry) return defaultGoal(cfg);
    const goal = parseGoal(entry.value, cfg.umaMoe.circleId);
    if (!goal) {
      log.warn(`ignoring invalid required fans goal cached in Turso for ${key}`);
      return defaultGoal(cfg);
    }
    return goal;
  } catch (err) {
    log.warn('could not read required fans goal from Turso; using default:', err);
    return defaultGoal(cfg);
  }
}

export async function writeRequiredFansGoal(
  cfg: AppConfig,
  requiredFans: number,
  updatedBy: string | null,
  now: Date = new Date(),
): Promise<RequiredFansGoal> {
  const goal: RequiredFansGoal = {
    circleId: cfg.umaMoe.circleId,
    requiredFans: normalizeRequiredFans(requiredFans),
    updatedAt: now.toISOString(),
    updatedBy,
  };
  await writeCacheEntry(cfg, requiredFansCacheKey(goal.circleId), goal, {
    updatedAt: goal.updatedAt,
  });
  return goal;
}
