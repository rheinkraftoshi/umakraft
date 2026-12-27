// Central config reader. Reads .env once; every module gets typed access.

import dotenv from 'dotenv';
dotenv.config();

function num(key: string, fallback: number): number {
  const raw = process.env[key];
  const parsed = raw ? Number(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : fallback;
}

function str(key: string, fallback = ''): string {
  return process.env[key] ?? fallback;
}

export const DEFAULT_UMAMOE_CIRCLE_ID = '974470619';

export class Config {
  static load() {
    const circleId = str('CIRCLE_ID').trim() || DEFAULT_UMAMOE_CIRCLE_ID;
    return {
      umaMoe: {
        apiKey: str('UMA_MOE_API_KEY'),
        baseUrl: str('UMA_MOE_BASE_URL', 'https://uma.moe'),
        cacheTtlMs: num('UMA_MOE_CACHE_TTL_MS', 600_000),
        circleId,
      },
      discord: {
        token: str('DISCORD_BOT_TOKEN'),
        guildId: str('DISCORD_GUILD_ID'),
        botCommandsChannelId: str('DISCORD_BOT_COMMANDS_CHANNEL'),
        notifyChannelId: str('DISCORD_NOTIFY_CHANNEL'),
        fanGainTrackerChannelId: str('DISCORD_FAN_GAIN_TRACKER_CHANNEL'),
      },
      lily: {
        routerUrl: str('LILY_ROUTER_URL', 'http://localhost:8080/v1'),
        apiKey: str('LILY_ROUTER_API_KEY'),
        model: str('LILY_MODEL_NAME', 'auto'),
      },
      agentWakeMs: num('AGENT_WAKE_MS', 30_000),
      logLevel: str('LOG_LEVEL', 'info'),
      turso: {
        url: str('TURSO_DATABASE_URL'),
        authToken: str('TURSO_AUTH_TOKEN'),
      },
      server: {
        port: num('PORT', 3000),
        externalUrl: str('RENDER_EXTERNAL_URL'),
        selfPingUrl: str('SELF_PING_URL'),
        selfPingIntervalMs: num('SELF_PING_INTERVAL_MS', 300_000),
      },
    };
  }
}

export type AppConfig = ReturnType<typeof Config.load>;
