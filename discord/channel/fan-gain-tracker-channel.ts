// Fan gain tracker channel — the only destination for hourly tracker posts.
// Every message suppresses notifications so the tracker does not spam members.

import {
  MessageFlags,
  type Client,
  type MessageCreateOptions,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';

const log = Logger('fan-gain-tracker');

export async function sendFanGainTrackerPost(
  client: Client,
  cfg: AppConfig,
  payload: Omit<MessageCreateOptions, 'flags' | 'allowedMentions'>,
): Promise<boolean> {
  const channelId = cfg.discord.fanGainTrackerChannelId;
  if (!channelId) {
    log.warn('DISCORD_FAN_GAIN_TRACKER_CHANNEL missing — tracker post skipped');
    return false;
  }

  try {
    const channel = await client.channels.fetch(channelId);
    if (
      !channel ||
      !channel.isTextBased() ||
      !('send' in channel) ||
      typeof channel.send !== 'function'
    ) {
      log.warn('fan-gain-tracker channel %s is missing or not sendable', channelId);
      return false;
    }
    await channel.send({
      ...payload,
      flags: MessageFlags.SuppressNotifications,
      allowedMentions: { parse: [] },
    });
    return true;
  } catch (err) {
    log.warn('fan gain tracker post failed:', err);
    return false;
  }
}

/** Deny @everyone/@here mentions on the tracker channel for extra protection. */
export async function suppressFanGainTrackerMentions(
  client: Client,
  cfg: AppConfig,
): Promise<boolean> {
  const channelId = cfg.discord.fanGainTrackerChannelId;
  if (!channelId) return false;

  try {
    const channel = await client.channels.fetch(channelId);
    if (
      !channel ||
      !('permissionOverwrites' in channel) ||
      !('guild' in channel) ||
      !channel.guild
    ) {
      log.warn('fan-gain-tracker channel %s is missing or not a guild channel', channelId);
      return false;
    }
    await channel.permissionOverwrites.edit(channel.guild.id, {
      MentionEveryone: false,
    });
    return true;
  } catch (err) {
    log.warn('could not suppress fan-gain-tracker mentions:', err);
    return false;
  }
}
