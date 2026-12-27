// Inactive circle members: former trainers still returned by uma.moe until
// their records are cleared at the next month's rollover. Their snapshots are
// stale compared with the latest active snapshot.

import type { CircleMemberFansMonthly } from '../umamoe-client';
import {
  ACTIVE_MEMBER_MAX_SNAPSHOT_AGE_MS,
  isActiveMember,
  latestMemberSnapshotMs,
  memberLastUpdatedMs,
  type MemberClassificationOptions,
} from './active-member';

export interface InactiveMember {
  id: number;
  circleId: number;
  viewerId: number;
  trainerName: string | null;
  shameScore: number | null;
  year: number;
  month: number;
  dailyFans: number[];
  lastUpdated: string | null;
  /** Whole days between this member's last snapshot and the newest snapshot. */
  daysSinceLastUpdate: number | null;
}

function daysSince(olderMs: number, newerMs: number): number | null {
  if (!Number.isFinite(olderMs) || !Number.isFinite(newerMs)) return null;
  return Math.max(0, Math.floor((newerMs - olderMs) / 86_400_000));
}

/** Convert a raw uma.moe member record into an inactive member. */
export function toInactiveMember(
  member: CircleMemberFansMonthly,
  latestSnapshotMs: number,
): InactiveMember {
  return {
    id: member.id,
    circleId: member.circle_id,
    viewerId: member.viewer_id,
    trainerName: member.trainer_name,
    shameScore: member.shame_score,
    year: member.year,
    month: member.month,
    dailyFans: member.daily_fans,
    lastUpdated: member.last_updated,
    daysSinceLastUpdate: daysSince(memberLastUpdatedMs(member), latestSnapshotMs),
  };
}

/** Build the inactive member list from a circle endpoint `members` array. */
export function getInactiveMembers(
  members: CircleMemberFansMonthly[],
  options: MemberClassificationOptions = {},
): InactiveMember[] {
  const latestSnapshotMs = latestMemberSnapshotMs(members);
  const maxSnapshotAgeMs = options.maxSnapshotAgeMs ?? ACTIVE_MEMBER_MAX_SNAPSHOT_AGE_MS;
  return members
    .filter((member) => !isActiveMember(member, latestSnapshotMs, maxSnapshotAgeMs))
    .map((member) => toInactiveMember(member, latestSnapshotMs));
}
