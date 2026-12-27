// Simple leveled logger with per-module tags.

import { Config } from './config';

export type Level = 'debug' | 'info' | 'warn' | 'error';

const RANK: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const LEVELS: readonly Level[] = ['debug', 'info', 'warn', 'error'];

function resolveMinLevel(): Level {
  const raw = Config.load().logLevel.toLowerCase() as Level;
  return LEVELS.includes(raw) ? raw : 'info';
}

const minLevel: Level = resolveMinLevel();

export function Logger(tag: string) {
  const stamp = (lvl: Level) =>
    `[${new Date().toISOString().slice(11, 19)}] [${tag}]`;

  return {
    debug: (...args: unknown[]) =>
      RANK.debug >= RANK[minLevel] && console.log(stamp('debug'), ...args),
    info: (...args: unknown[]) =>
      RANK.info >= RANK[minLevel] && console.log(stamp('info'), ...args),
    warn: (...args: unknown[]) =>
      RANK.warn >= RANK[minLevel] && console.warn(stamp('warn'), ...args),
    error: (...args: unknown[]) =>
      RANK.error >= RANK[minLevel] && console.error(stamp('error'), ...args),
  };
}
