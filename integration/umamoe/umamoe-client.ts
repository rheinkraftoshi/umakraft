// uma.moe integration — circle info and member fan data.
// API reference: integration/umamoe/uma-moe-endpoint-api.yaml

import { AppConfig } from '../../app-runtime/config';
import { fetchUmaMoeJson } from './umamoe-http';

export interface CircleMemberFansMonthly {
  id: number;
  circle_id: number;
  viewer_id: number;
  trainer_name: string | null;
  shame_score: number | null;
  year: number;
  month: number;
  /** 31-element array of cumulative daily fan totals. */
  daily_fans: number[];
  last_updated: string | null;
  previous_circle_id: number | null;
  previous_circle_name: string | null;
  next_month_start: number | null;
}

export interface Circle {
  circle_id: number;
  name: string;
  comment: string | null;
  leader_viewer_id: number | null;
  leader_name: string | null;
  member_count: number | null;
  join_style: number | null;
  policy: number | null;
  created_at: string | null;
  last_updated: string | null;
  monthly_rank: number | null;
  monthly_point: number | null;
  last_month_rank: number | null;
  last_month_point: number | null;
  archived: boolean | null;
  yesterday_updated: string | null;
  yesterday_points: number | null;
  yesterday_rank: number | null;
  live_points: number | null;
  live_rank: number | null;
  last_live_update: string | null;
}

export interface CircleResponse {
  circle: Circle;
  members: CircleMemberFansMonthly[];
  club_rank: number | null;
  fans_to_next_tier: number | null;
  fans_to_lower_tier: number | null;
  yesterday_fans_to_next_tier: number | null;
  yesterday_fans_to_lower_tier: number | null;
}

export class UmamoeClient {
  constructor(private cfg: AppConfig) {}

  public connect(): void {
    console.log("(≧◡≦) ♡ Umamoe client connecting...");
  }

  /**
   * GET /api/v4/circles — circle details + monthly member fan data.
   * Uses CIRCLE_ID from config unless a circle ID is passed explicitly.
   */
  public async fetchCircle(circleId: string = this.cfg.umaMoe.circleId): Promise<CircleResponse> {
    const { apiKey, baseUrl } = this.cfg.umaMoe;
    if (!apiKey) throw new Error('UMA_MOE_API_KEY is missing');
    if (!circleId) throw new Error('CIRCLE_ID is missing');

    const url = `${baseUrl}/api/v4/circles?circle_id=${encodeURIComponent(circleId)}`;
    return fetchUmaMoeJson<CircleResponse>(url, {
      'X-API-Key': apiKey,
      Accept: 'application/json',
      'Accept-Encoding': 'identity',
      'User-Agent': 'Mozilla/5.0 (compatible; Umakraft/1.0; +https://github.com/rheinkraftoshi/umakraft)',
    });
  }
}
