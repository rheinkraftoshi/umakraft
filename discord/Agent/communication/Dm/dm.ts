// Direct messages — let users talk to Lily privately through Discord DMs.

import { ChannelType } from 'discord.js';
import type { Client, Message } from 'discord.js';
import type { AppConfig } from '../../../../app-runtime/config';
import { Logger } from '../../../../app-runtime/logger';
import { createLilyRouter, type LilyAiRouter } from '../../LilyAi/lily';
import { renderTemplate } from '../message-template';
import { replyToMessage } from '../reply';
import { askWithPersistentChat } from '../chat-context';
import {
  createChatTopicStore,
  type ChatTopicStore,
} from '../../../../integration/turso/chat-topic-store';

const log = Logger('discord-dm');

export async function handleDmMessage(
  message: Message,
  cfg: AppConfig,
  router: LilyAiRouter = createLilyRouter(cfg),
  chatStore: ChatTopicStore | null = createChatTopicStore(cfg),
): Promise<void> {
  if (message.author.bot) return;
  if (message.channel.type !== ChannelType.DM) return;

  const prompt = message.content.trim();
  if (!prompt) return;

  try {
    await message.channel.sendTyping().catch(() => undefined);
    const answer = await askWithPersistentChat(router, chatStore, {
      discordUserId: message.author.id,
      prompt,
    });
    await replyToMessage(message, answer);
  } catch (err) {
    log.error('dm message failed for user %s:', message.author.id, err);
    await replyToMessage(
      message,
      renderTemplate('error', { reason: 'could not reach LilyAi router' }),
    ).catch((replyErr: unknown) => {
      log.warn('dm error reply failed:', replyErr);
    });
  }
}

export function registerDmHandler(client: Client, cfg: AppConfig): void {
  const router = createLilyRouter(cfg);
  const chatStore = createChatTopicStore(cfg);
  client.on('messageCreate', (message: Message) => {
    if (message.channel.type !== ChannelType.DM) return;
    void handleDmMessage(message, cfg, router, chatStore);
  });
}
