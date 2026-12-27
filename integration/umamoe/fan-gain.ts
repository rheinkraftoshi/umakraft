// Fan gain calculations from uma.moe monthly member snapshots.
// daily_fans layout: index 0 = previous month's closing total (baseline),
// indices 1..31 = cumulative fan total at the end of that day of the month.

import type { CircleMemberFansMonthly } from './umamoe-client';

export type FanGainPeriod = 'daily' | 'weekly' | 'monthly';

export interface FanGainSummary {
  period: FanGainPeriod;
  gain: number;
  /** 1-based day-of-month range used for the calculation. */
  startDay: number;
  endDay: number;
  year: number;
  month: number;
}

/** Return the latest day of the month with a recorded cumulative fan total. */
export function latestRecordedDay(dailyFans: readonly number[]): number {
  let latest = 0;
  const last = Math.min(dailyFans.length - 1, 31);
  for (let day = 1; day <= last; day += 1) {
    if (dailyFans[day] !== 0) latest = day;
  }
  return latest;
}

/**
 * Start day of the week containing `day`, using Monday as the week start.
 * If Monday falls in the previous month, the week is clipped to day 1 of
 * the current month. The next Monday resets the week normally.
 */
export function weekStartDay(year: number, month: number, day: number): number {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  return Math.max(1, day - daysSinceMonday);
}

export function getFanGain(
  member: CircleMemberFansMonthly,
  period: FanGainPeriod,
): FanGainSummary | null {
  const endDay = latestRecordedDay(member.daily_fans);
  if (endDay === 0) return null;

  let startDay = 1;
  if (period === 'daily') {
    startDay = endDay;
  } else if (period === 'weekly') {
    startDay = weekStartDay(member.year, member.month, endDay);
  }

  const endTotal = member.daily_fans[endDay] ?? 0;
  // The API occasionally returns the previous-month baseline sign-flipped
  // (e.g. negative while all cumulative totals are positive). Normalize it
  // before subtracting so monthly and clipped-week gains stay accurate.
  const priorTotal =
    startDay === 1
      ? Math.abs(member.daily_fans[0] ?? 0)
      : (member.daily_fans[startDay - 1] ?? 0);

  return {
    period,
    gain: endTotal - priorTotal,
    startDay,
    endDay,
    year: member.year,
    month: member.month,
  };
}
