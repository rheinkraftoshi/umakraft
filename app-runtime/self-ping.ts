// Periodic self-ping to the public health endpoint so Render web services
// do not spin down from inactivity.

import type { AppConfig } from './config';
import { Logger } from './logger';

const log = Logger('self-ping');
const PING_TIMEOUT_MS = 10_000;

export interface SelfPingHandle {
  url: string;
  stop(): void;
}

export function resolveSelfPingUrl(cfg: AppConfig): string {
  if (cfg.server.selfPingUrl) return cfg.server.selfPingUrl;
  if (cfg.server.externalUrl) {
    return `${cfg.server.externalUrl.replace(/\/+$/, '')}/health`;
  }
  return `http://127.0.0.1:${cfg.server.port}/health`;
}

export function startSelfPing(cfg: AppConfig): SelfPingHandle {
  const url = resolveSelfPingUrl(cfg);
  const intervalMs = cfg.server.selfPingIntervalMs;

  if (!(intervalMs > 0)) {
    log.info('self ping disabled');
    return { url, stop: () => undefined };
  }

  let timer: NodeJS.Timeout | null = null;
  let stopped = false;

  const ping = async (): Promise<void> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'User-Agent': 'umakraft-self-ping' },
        signal: controller.signal,
      });
      if (!res.ok) {
        log.warn('self ping %s returned HTTP %d', url, res.status);
      } else {
        log.debug('self ping ok (%d)', res.status);
      }
    } catch (err) {
      log.warn('self ping failed:', err);
    } finally {
      clearTimeout(timeout);
      if (!stopped) {
        timer = setTimeout(() => void ping(), intervalMs);
      }
    }
  };

  log.info('self ping every %d ms → %s', intervalMs, url);
  timer = setTimeout(() => void ping(), intervalMs);

  return {
    url,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
