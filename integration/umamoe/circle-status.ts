// Derive the current circle status shown by /circle from the circles endpoint.

import type { CircleResponse } from './umamoe-client';

const CLUB_RANK_TIER_NAMES = [
  'D',
  'D+',
  'C',
  'C+',
  'B',
  'B+',
  'A',
  'A+',
  'S',
  'S+',
  'SS',
] as const;

export interface CircleStatus {
  circleId: number;
  name: string;
  /** Current rank, preferring the live value when available. */
  rank: number | null;
  /** Current gain/points, preferring the live value when available. */
  gain: number | null;
  tierIndex: number | null;
  tierName: string | null;
}

export function clubRankTierName(clubRank: number | null): string | null {
  if (clubRank === null) return null;
  return CLUB_RANK_TIER_NAMES[clubRank - 1] ?? null;
}

export function getCircleStatus(response: CircleResponse): CircleStatus {
  const { circle } = response;
  return {
    circleId: circle.circle_id,
    name: circle.name,
    rank: circle.live_rank ?? circle.monthly_rank,
    gain: circle.live_points ?? circle.monthly_point,
    tierIndex: response.club_rank,
    tierName: clubRankTierName(response.club_rank),
  };
}
