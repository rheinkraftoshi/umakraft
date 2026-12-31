// Monthly required-fans reminder: checks active members' monthly fan gain
// on the last day of each JST month at 23:00 (one hour before the tally)
// and posts a no-ping summary to the fan-gain-tracker channel.

import { EmbedBuilder, type Client } from 'discord.js';
import type { AppConfig } from '../../../app-runtime/config';
import { Logger } from '../../../app-runtime/logger';
import type {
  CircleMemberFansMonthly,
  CircleResponse,
} from '../../../integration/umamoe/umamoe-client';
import { fetchCachedCircle } from '../../../integration/umamoe/umamoe-cache';
import { getFanGain } from '../../../integration/umamoe/fan-gain';
import {
  isActiveMember,
  latestMemberSnapshotMs,
} from '../../../integration/umamoe/members/active-member';
import { readCacheEntry, writeCacheEntry } from '../../../integration/turso/cache-store';
import { hasTursoConfig } from '../../../integration/turso/turso-client';
import { sendFanGainTrackerPost } from '../../channel/fan-gain-tracker-channel';
import { readRequiredFansGoal } from './required-fans-store';

const log = Logger('fan-goal-reminder');

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
// Node timers are 32-bit; clamp long waits and recompute on wake.
const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 5 * 60 * 1000;
const REMINDER_HOUR_JST = 23;
const MAX_REMINDER_ROWS = 30;

export interface UnderGoalMember {
  viewerId: number;
  trainerName: string | null;
  gain: number;
  shortfall: number;
}

export interface RequiredFansEvaluation {
  requiredFans: number;
  activeMembers: number;
  metCount: number;
  under: UnderGoalMember[];
}

export interface JstDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
}

export function jstParts(date: Date): JstDateParts {
  const shifted = new Date(date.getTime() + JST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
  };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Convert a JST wall-clock time to its UTC Date. */
export function jstTimeToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - 9, minute, 0, 0));
}

/** Reminder time for a JST month: last day at 23:00 JST. */
export function monthlyReminderAt(year: number, month: number): Date {
  return jstTimeToDate(
    year,
    month,
    daysInMonth(year, month),
    REMINDER_HOUR_JST,
    0,
  );
}

export function nextMonthlyReminderAt(now: Date = new Date()): Date {
  const parts = jstParts(now);
  const thisMonth = monthlyReminderAt(parts.year, parts.month);
  if (thisMonth.getTime() > now.getTime()) return thisMonth;

  const nextYear = parts.month === 12 ? parts.year + 1 : parts.year;
  const nextMonth = parts.month === 12 ? 1 : parts.month + 1;
  return monthlyReminderAt(nextYear, nextMonth);
}

/** True during the last hour of the last JST day of the month. */
export function isReminderDueNow(now: Date = new Date()): boolean {
  const parts = jstParts(now);
  return (
    parts.day === daysInMonth(parts.year, parts.month) &&
    parts.hour >= REMINDER_HOUR_JST
  );
}

export function jstPeriodKey(now: Date = new Date()): string {
  const parts = jstParts(now);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}`;
}

export function reminderSentCacheKey(circleId: string): string {
  const normalized = circleId.trim();
  if (!normalized) throw new Error('circleId is required');
  return `fan-goal-reminder:last-sent:${normalized}`;
}

export function evaluateRequiredFans(
  members: CircleMemberFansMonthly[],
  requiredFans: number,
): RequiredFansEvaluation {
  const latestSnapshotMs = latestMemberSnapshotMs(members);
  const active = members.filter((member) =>
    isActiveMember(member, latestSnapshotMs),
  );

  const under = active
    .map((member) => {
      const gain = getFanGain(member, 'monthly')?.gain ?? 0;
      return {
        viewerId: member.viewer_id,
        trainerName: member.trainer_name,
        gain,
        shortfall: Math.max(0, requiredFans - gain),
      };
    })
    .filter((member) => member.gain < requiredFans)
    .sort((a, b) => {
      if (b.gain !== a.gain) return b.gain - a.gain;
      const byName = (a.trainerName ?? '').localeCompare(b.trainerName ?? '');
      if (byName !== 0) return byName;
      return a.viewerId - b.viewerId;
    });

  return {
    requiredFans,
    activeMembers: active.length,
    metCount: active.length - under.length,
    under,
  };
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|>~]/g, '\\$&');
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export function buildRequiredFansReminderEmbed(
  circle: CircleResponse['circle'],
  evaluation: RequiredFansEvaluation,
  now: Date = new Date(),
): EmbedBuilder {
  const target = formatNumber(evaluation.requiredFans);
  const periodKey = jstPeriodKey(now);
  const color =
    evaluation.activeMembers === 0
      ? 0x99aab5
      : evaluation.under.length === 0
        ? 0x57f287
        : 0xfee75c;

  let description: string;
  if (evaluation.activeMembers === 0) {
    description = 'No active members found to check against the required fans goal.';
  } else if (evaluation.under.length === 0) {
    description = `All **${evaluation.activeMembers}** active members have reached the **${target}** monthly fan goal! ✧`;
  } else {
    const lines = evaluation.under.slice(0, MAX_REMINDER_ROWS).map((member) => {
      const name = escapeMarkdown(member.trainerName?.trim() || 'Unknown trainer');
      return `• **${name}** — ${formatNumber(member.gain)} / ${target} (**${formatNumber(
        member.shortfall,
      )}** short)`;
    });
    const hidden = evaluation.under.length - lines.length;
    if (hidden > 0) lines.push(`…and **${hidden}** more below goal.`);
    description = `Monthly tally is in 1 hour (00:00 JST). Goal: **${target}** fans per active member.\n\n${lines.join(
      '\n',
    )}`;
  }

  return new EmbedBuilder()
    .setTitle(`${escapeMarkdown(circle.name)} — Required fans reminder`)
    .setDescription(description)
    .setColor(color)
    .setFooter({
      text: `Circle ${circle.circle_id} • ${evaluation.metCount}/${evaluation.activeMembers} met goal • ${periodKey} JST`,
    })
    .setTimestamp(now);
}

async function readLastSentPeriod(cfg: AppConfig): Promise<string | null> {
  if (!hasTursoConfig(cfg)) return null;
  try {
    const key = reminderSentCacheKey(cfg.umaMoe.circleId);
    const entry = await readCacheEntry<unknown>(cfg, key);
    if (!entry || !entry.value || typeof entry.value !== 'object') return null;
    const periodKey = (entry.value as { periodKey?: unknown }).periodKey;
    return typeof periodKey === 'string' ? periodKey : null;
  } catch (err) {
    log.warn('could not read reminder state from Turso:', err);
    return null;
  }
}

async function writeLastSentPeriod(
  cfg: AppConfig,
  periodKey: string,
  now: Date,
): Promise<void> {
  if (!hasTursoConfig(cfg)) return;
  try {
    await writeCacheEntry(
      cfg,
      reminderSentCacheKey(cfg.umaMoe.circleId),
      { periodKey, sentAt: now.toISOString() },
      { updatedAt: now.toISOString() },
    );
  } catch (err) {
    log.warn('could not persist reminder state to Turso:', err);
  }
}

export class FanGoalReminder {
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private lastSentPeriodKey: string | null = null;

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
      this.lastSentPeriodKey = await readLastSentPeriod(this.cfg);
      const now = new Date();
      if (isReminderDueNow(now)) await this.sendReminderIfNeeded(now);
    } catch (err) {
      log.warn('initial required-fans reminder check failed:', err);
    }
    this.scheduleNext();
  }

  private scheduleNext(): void {
    if (this.stopped || this.timer) return;
    const now = new Date();

    // Retry within the final hour if an earlier attempt could not post.
    if (
      isReminderDueNow(now) &&
      this.lastSentPeriodKey !== jstPeriodKey(now)
    ) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.tick();
      }, RETRY_DELAY_MS);
      return;
    }

    const next = nextMonthlyReminderAt(now);
    const delay = next.getTime() - now.getTime();

    if (delay > MAX_TIMEOUT_MS) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.scheduleNext();
      }, MAX_TIMEOUT_MS);
      return;
    }

    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, Math.max(1000, delay));
  }

  private async tick(): Promise<void> {
    const now = new Date();
    try {
      if (isReminderDueNow(now)) await this.sendReminderIfNeeded(now);
    } catch (err) {
      log.error('required-fans reminder failed:', err);
    }
    this.scheduleNext();
  }

  async sendReminderIfNeeded(now: Date = new Date()): Promise<boolean> {
    const periodKey = jstPeriodKey(now);
    if (this.lastSentPeriodKey === periodKey) return false;

    const persistedPeriod = await readLastSentPeriod(this.cfg);
    if (persistedPeriod === periodKey) {
      this.lastSentPeriodKey = periodKey;
      return false;
    }

    const goal = await readRequiredFansGoal(this.cfg);
    const response = await fetchCachedCircle(this.cfg, this.cfg.umaMoe.circleId);
    const evaluation = evaluateRequiredFans(response.members, goal.requiredFans);
    const embed = buildRequiredFansReminderEmbed(response.circle, evaluation, now);
    const sent = await sendFanGainTrackerPost(this.client, this.cfg, {
      embeds: [embed],
    });
    if (!sent) {
      log.warn('required-fans reminder not sent; will retry at next check');
      return false;
    }

    this.lastSentPeriodKey = periodKey;
    await writeLastSentPeriod(this.cfg, periodKey, now);
    log.info(
      'posted required-fans reminder for %s (%d/%d met goal)',
      periodKey,
      evaluation.metCount,
      evaluation.activeMembers,
    );
    return true;
  }
}
