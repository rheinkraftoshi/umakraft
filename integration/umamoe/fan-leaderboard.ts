// Circle fan-gain leaderboard built from active member snapshots.

import type { CircleMemberFansMonthly } from './umamoe-client';
import { getFanGain, type FanGainPeriod } from './fan-gain';
import {
  isActiveMember,
  latestMemberSnapshotMs,
} from './members/active-member';

export interface FanLeaderboardEntry {
  rank: number;
  viewerId: number;
  trainerName: string | null;
  gain: number;
  year: number;
  month: number;
  startDay: number | null;
  endDay: number | null;
}

export interface FanLeaderboard {
  period: FanGainPeriod;
  entries: FanLeaderboardEntry[];
  activeMemberCount: number;
  year: number | null;
  month: number | null;
  startDay: number | null;
  endDay: number | null;
}

export function buildFanLeaderboard(
  members: CircleMemberFansMonthly[],
  period: FanGainPeriod,
): FanLeaderboard {
  const latestSnapshotMs = latestMemberSnapshotMs(members);
  const activeMembers = members.filter((member) =>
    isActiveMember(member, latestSnapshotMs),
  );

  const sorted = activeMembers
    .map((member) => {
      const summary = getFanGain(member, period);
      return {
        viewerId: member.viewer_id,
        trainerName: member.trainer_name,
        gain: summary?.gain ?? 0,
        year: summary?.year ?? member.year,
        month: summary?.month ?? member.month,
        startDay: summary?.startDay ?? null,
        endDay: summary?.endDay ?? null,
      };
    })
    .sort((a, b) => {
      if (b.gain !== a.gain) return b.gain - a.gain;
      const byName = (a.trainerName ?? '').localeCompare(b.trainerName ?? '');
      if (byName !== 0) return byName;
      return a.viewerId - b.viewerId;
    });

  const entries = sorted.map((entry, index) => ({
    rank: index + 1,
    ...entry,
  }));

  const reference =
    entries.find((entry) => entry.startDay !== null && entry.endDay !== null) ??
    entries[0];

  return {
    period,
    entries,
    activeMemberCount: activeMembers.length,
    year: reference?.year ?? null,
    month: reference?.month ?? null,
    startDay: reference?.startDay ?? null,
    endDay: reference?.endDay ?? null,
  };
}
