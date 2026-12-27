// Task: delete Discord chat messages older than 30 days.

import type { Client, Collection, Message, Snowflake, TextBasedChannel } from 'discord.js';
import { Logger } from '../../../app-runtime/logger';

const log = Logger('chat-delete');

const DISCORD_EPOCH_MS = 1420070400000n;
const DAY_MS = 24 * 60 * 60 * 1000;

export const CHAT_RETENTION_DAYS = 30;
export const CHAT_RETENTION_MS = CHAT_RETENTION_DAYS * DAY_MS;

export interface ChatDeleteOptions {
  /** Reference time in ms; defaults to Date.now(). */
  now?: number;
  /** Retention window in ms; defaults to 30 days. */
  retentionMs?: number;
}

export interface ChatDeleteResult {
  deleted: number;
  failed: number;
}

export function isChatOlderThanRetention(
  createdTimestamp: number,
  now: number = Date.now(),
  retentionMs: number = CHAT_RETENTION_MS,
): boolean {
  return now - createdTimestamp > retentionMs;
}

function timestampToSnowflake(timestampMs: number): string {
  return ((BigInt(Math.trunc(timestampMs)) - DISCORD_EPOCH_MS) << 22n).toString();
}

/**
 * Delete messages older than the retention window from one text channel.
 * Uses individual deletes because Discord bulk delete only allows < 14 days.
 */
export async function deleteOldChatMessages(
  channel: TextBasedChannel,
  options: ChatDeleteOptions = {},
): Promise<ChatDeleteResult> {
  const now = options.now ?? Date.now();
  const retentionMs = options.retentionMs ?? CHAT_RETENTION_MS;
  const cutoff = now - retentionMs;
  let before: string | undefined = timestampToSnowflake(cutoff);
  const result: ChatDeleteResult = { deleted: 0, failed: 0 };

  while (before) {
    const batch: Collection<Snowflake, Message> = await channel.messages.fetch({
      limit: 100,
      before,
    });
    if (batch.size === 0) break;

    let oldestId: string = batch.first()!.id;
    for (const message of batch.values()) {
      if (BigInt(message.id) < BigInt(oldestId)) oldestId = message.id;
      if (message.createdTimestamp >= cutoff) continue;

      try {
        await message.delete();
        result.deleted += 1;
      } catch (err) {
        result.failed += 1;
        log.warn('failed to delete message %s in %s:', message.id, channel.id, err);
      }
    }

    if (batch.size < 100 || oldestId === before) break;
    before = oldestId;
  }

  return result;
}

/** Delete old messages across the given Discord channel IDs. */
export async function deleteOldChats(
  client: Client,
  channelIds: readonly string[],
  options: ChatDeleteOptions = {},
): Promise<ChatDeleteResult> {
  const total: ChatDeleteResult = { deleted: 0, failed: 0 };

  for (const channelId of channelIds) {
    try {
      const channel = await client.channels.fetch(channelId);
      if (!channel || !channel.isTextBased()) {
        log.warn('skipping channel %s: not a text-based channel', channelId);
        continue;
      }
      const result = await deleteOldChatMessages(channel, options);
      total.deleted += result.deleted;
      total.failed += result.failed;
    } catch (err) {
      log.warn('chat-delete failed for channel %s:', channelId, err);
      total.failed += 1;
    }
  }

  return total;
}
