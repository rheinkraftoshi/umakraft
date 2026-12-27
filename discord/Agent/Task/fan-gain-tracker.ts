// Task: hourly fan-gain tracker for the configured uma.moe circle.
// Posts only to #fan-gain-tracker and keeps the previous snapshot on disk.

import fs from 'node:fs';
import path from 'node:path';
import { EmbedBuilder, type Client } from 'discord.js';
import type { AppConfig } from '../../../app-runtime/config';
import { Logger } from '../../../app-runtime/logger';
import type { CircleResponse } from '../../../integration/umamoe/umamoe-client';
import { fetchCachedCircle } from '../../../integration/umamoe/umamoe-cache';
import { getActiveMembers } from '../../../integration/umamoe/members/active-member';
import { latestRecordedDay } from '../../../integration/umamoe/fan-gain';
import { readCacheEntry, writeCacheEntry } from '../../../integration/turso/cache-store';
import { hasTursoConfig } from '../../../integration/turso/turso-client';
import { sendFanGainTrackerPost } from '../../channel/fan-gain-tracker-channel';

const log = Logger('fan-gain-tracker');

export const FAN_GAIN_TRACKER_INTERVAL_MS = 60 * 60 * 1000;
export const FAN_GAIN_TRACKER_STATE_PATH = path.resolve(
  process.cwd(),
  'discord',
  'Agent',
  'Task',
  'fan-gain-tracker-state.json',
);

export interface FanGainSnapshot {
  circleId: string;
  circleName: string;
  totalFans: number;
  activeMembers: number;
  capturedAt: string;
}

export function snapshotFromCircle(
  response: CircleResponse,
  now: Date = new Date(),
): FanGainSnapshot {
  const active = getActiveMembers(response.members);
  let totalFans = 0;

  for (const member of active) {
    const day = latestRecordedDay(member.dailyFans);
    if (day > 0) totalFans += member.dailyFans[day] ?? 0;
  }

  return {
    circleId: String(response.circle.circle_id),
    circleName: response.circle.name,
    totalFans,
    activeMembers: active.length,
    capturedAt: now.toISOString(),
  };
}

export async function captureFanGainSnapshot(
  cfg: AppConfig,
  now: Date = new Date(),
): Promise<FanGainSnapshot> {
  const response = await fetchCachedCircle(cfg, cfg.umaMoe.circleId);
  return snapshotFromCircle(response, now);
}

export function fanGainTrackerCacheKey(circleId: string): string {
  const normalized = circleId.trim();
  if (!normalized) throw new Error('circleId is required');
  return `fan-gain-tracker:${normalized}`;
}

function parseTrackerSnapshot(value: unknown): FanGainSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as Partial<FanGainSnapshot>;
  if (
    typeof parsed.totalFans !== 'number' ||
    !Number.isFinite(parsed.totalFans) ||
    typeof parsed.circleId !== 'string' ||
    typeof parsed.circleName !== 'string' ||
    typeof parsed.capturedAt !== 'string'
  ) {
    return null;
  }
  return {
    circleId: parsed.circleId,
    circleName: parsed.circleName,
    totalFans: parsed.totalFans,
    activeMembers: typeof parsed.activeMembers === 'number' ? parsed.activeMembers : 0,
    capturedAt: parsed.capturedAt,
  };
}

function readLocalTrackerState(): FanGainSnapshot | null {
  try {
    const raw = fs.readFileSync(FAN_GAIN_TRACKER_STATE_PATH, 'utf8');
    return parseTrackerSnapshot(JSON.parse(raw));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    log.warn('could not read tracker state; starting fresh:', err);
    return null;
  }
}

export async function readTrackerState(cfg: AppConfig): Promise<FanGainSnapshot | null> {
  const local = readLocalTrackerState();
  if (local) {
    if (hasTursoConfig(cfg)) {
      try {
        const key = fanGainTrackerCacheKey(local.circleId);
        const existing = await readCacheEntry<unknown>(cfg, key);
        if (!existing) {
          await writeCacheEntry(cfg, key, local, { updatedAt: local.capturedAt });
        }
      } catch (err) {
        log.warn('could not mirror local tracker state to Turso:', err);
      }
    }
    return local;
  }
  if (!hasTursoConfig(cfg)) return null;

  try {
    const key = fanGainTrackerCacheKey(cfg.umaMoe.circleId);
    const entry = await readCacheEntry<unknown>(cfg, key);
    if (!entry) return null;
    const snapshot = parseTrackerSnapshot(entry.value);
    if (!snapshot) {
      log.warn(`ignoring invalid tracker state cached in Turso for ${key}`);
      return null;
    }
    return snapshot;
  } catch (err) {
    log.warn('could not read tracker state from Turso; starting fresh:', err);
    return null;
  }
}

function writeLocalTrackerState(snapshot: FanGainSnapshot): void {
  fs.mkdirSync(path.dirname(FAN_GAIN_TRACKER_STATE_PATH), { recursive: true });
  const tempPath = `${FAN_GAIN_TRACKER_STATE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, FAN_GAIN_TRACKER_STATE_PATH);
}

export async function writeTrackerState(
  cfg: AppConfig,
  snapshot: FanGainSnapshot,
): Promise<void> {
  try {
    writeLocalTrackerState(snapshot);
  } catch (err) {
    log.warn('could not write local tracker state:', err);
  }

  if (!hasTursoConfig(cfg)) return;
  try {
    await writeCacheEntry(cfg, fanGainTrackerCacheKey(snapshot.circleId), snapshot, {
      updatedAt: snapshot.capturedAt,
    });
  } catch (err) {
    log.warn('could not mirror tracker state to Turso:', err);
  }
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatDelta(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${formatNumber(delta)}`;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function buildFanGainTrackerEmbed(
  current: FanGainSnapshot,
  previous: FanGainSnapshot | null,
): EmbedBuilder {
  const delta = previous ? current.totalFans - previous.totalFans : 0;
  const period = previous
    ? `${formatTimestamp(previous.capturedAt)} → ${formatTimestamp(current.capturedAt)}`
    : `Baseline at ${formatTimestamp(current.capturedAt)}`;
  const color = delta > 0 ? 0x57f287 : delta < 0 ? 0xed4245 : 0x99aab5;

  return new EmbedBuilder()
    .setTitle(`${current.circleName} — Hourly fan gain`)
    .setColor(color)
    .addFields(
      {
        name: 'Total fans',
        value: `**${formatNumber(current.totalFans)}**`,
        inline: true,
      },
      {
        name: 'Increased',
        value: `**${formatDelta(delta)}**`,
        inline: true,
      },
      {
        name: 'Period',
        value: period,
        inline: false,
      },
    )
    .setFooter({
      text: `Circle ${current.circleId} • ${current.activeMembers} active members`,
    })
    .setTimestamp(new Date(current.capturedAt));
}

export class FanGainTracker {
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private client: Client, private cfg: AppConfig) {}

  start(): void {
    if (this.timer) return;
    this.stopped = false;
    void this.initialize();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async initialize(): Promise<void> {
    try {
      const current = await captureFanGainSnapshot(this.cfg);
      if (!(await readTrackerState(this.cfg))) await writeTrackerState(this.cfg, current);
    } catch (err) {
      log.warn('initial fan gain snapshot failed:', err);
    }
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (this.stopped || this.timer) return;
    const now = Date.now();
    const nextHour = Math.floor(now / FAN_GAIN_TRACKER_INTERVAL_MS) * FAN_GAIN_TRACKER_INTERVAL_MS + FAN_GAIN_TRACKER_INTERVAL_MS;
    const delay = Math.max(1000, nextHour - now);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, delay);
  }

  private async tick(): Promise<void> {
    try {
      await this.postUpdate();
    } catch (err) {
      log.error('hourly fan gain update failed:', err);
    }
    this.scheduleNext();
  }

  async postUpdate(now: Date = new Date()): Promise<FanGainSnapshot | null> {
    const current = await captureFanGainSnapshot(this.cfg, now);
    const previous = await readTrackerState(this.cfg);
    const embed = buildFanGainTrackerEmbed(current, previous);
    const sent = await sendFanGainTrackerPost(this.client, this.cfg, { embeds: [embed] });
    if (!sent) {
      log.warn('fan gain tracker post not sent; keeping previous baseline');
      return null;
    }
    await writeTrackerState(this.cfg, current);
    return current;
  }
}
