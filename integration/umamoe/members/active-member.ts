// Active circle members: trainers still being refreshed by uma.moe.
//
// The club cap is 30, but `/api/v4/circles` may return more than 30 member
// records because trainers who left remain listed until the next month's
// cleanup. Active members are those whose snapshot is still current relative
// to the newest member snapshot.

import type { CircleMemberFansMonthly } from '../umamoe-client';

/** Maximum age (ms) relative to the newest member snapshot to count as active. */
export const ACTIVE_MEMBER_MAX_SNAPSHOT_AGE_MS = 24 * 60 * 60 * 1000;

export interface ActiveMember {
  id: number;
  circleId: number;
  viewerId: number;
  trainerName: string | null;
  shameScore: number | null;
  year: number;
  month: number;
  dailyFans: number[];
  lastUpdated: string | null;
}

export interface MemberClassificationOptions {
  /** Override the active-snapshot age limit (ms). */
  maxSnapshotAgeMs?: number;
}

/** Parse a member's `last_updated` as epoch ms, or `-Infinity` when invalid. */
export function memberLastUpdatedMs(member: CircleMemberFansMonthly): number {
  if (!member.last_updated) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(member.last_updated);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/** Timestamp of the freshest member snapshot in the list. */
export function latestMemberSnapshotMs(members: CircleMemberFansMonthly[]): number {
  return members.reduce(
    (latest, member) => Math.max(latest, memberLastUpdatedMs(member)),
    Number.NEGATIVE_INFINITY,
  );
}

/** True when the member's snapshot is within the active freshness window. */
export function isActiveMember(
  member: CircleMemberFansMonthly,
  latestSnapshotMs: number,
  maxSnapshotAgeMs = ACTIVE_MEMBER_MAX_SNAPSHOT_AGE_MS,
): boolean {
  const updatedMs = memberLastUpdatedMs(member);
  if (!Number.isFinite(updatedMs) || !Number.isFinite(latestSnapshotMs)) return false;
  const ageMs = latestSnapshotMs - updatedMs;
  return ageMs >= 0 && ageMs <= maxSnapshotAgeMs;
}

/** Convert a raw uma.moe member record into an active member. */
export function toActiveMember(member: CircleMemberFansMonthly): ActiveMember {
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
  };
}

/** Build the active member list from a circle endpoint `members` array. */
export function getActiveMembers(
  members: CircleMemberFansMonthly[],
  options: MemberClassificationOptions = {},
): ActiveMember[] {
  const latestSnapshotMs = latestMemberSnapshotMs(members);
  const maxSnapshotAgeMs = options.maxSnapshotAgeMs ?? ACTIVE_MEMBER_MAX_SNAPSHOT_AGE_MS;
  return members
    .filter((member) => isActiveMember(member, latestSnapshotMs, maxSnapshotAgeMs))
    .map(toActiveMember);
}
