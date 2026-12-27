// Single outbound notification channel — always #bot-notify.

import type { Client } from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';

const log = Logger('discord');

export async function sendNotification(
  client: Client,
  cfg: AppConfig,
  text: string,
): Promise<boolean> {
  const channelId = cfg.discord.notifyChannelId;
  if (!channelId) {
    log.warn('DISCORD_NOTIFY_CHANNEL missing — notification skipped');
    return false;
  }
  if (!text.trim()) return false;

  try {
    const channel =
      client.channels.cache.get(channelId) ?? (await client.channels.fetch(channelId));
    if (!channel || !('send' in channel) || typeof channel.send !== 'function') {
      log.warn('notify channel %s is missing or not sendable', channelId);
      return false;
    }
    await channel.send(text);
    return true;
  } catch (err) {
    log.warn('notify message failed:', err);
    return false;
  }
}
