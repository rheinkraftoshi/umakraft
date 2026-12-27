// Guild AI triggers — Lily responds when directly mentioned or when someone
// replies to one of her messages. DM messages are handled by the DM module.

import { ChannelType } from 'discord.js';
import type { Client, Message } from 'discord.js';
import type { AppConfig } from '../../../app-runtime/config';
import { Logger } from '../../../app-runtime/logger';
import { createLilyRouter, type LilyAiRouter } from '../LilyAi/lily';
import { renderTemplate } from './message-template';
import { mentionUser } from './mention';
import { replyToMessage } from './reply';
import { askWithPersistentChat } from './chat-context';
import {
  createChatTopicStore,
  type ChatTopicStore,
} from '../../../integration/turso/chat-topic-store';

const log = Logger('discord-ai');

export function hasBotMention(content: string, botId: string): boolean {
  return content.includes(mentionUser(botId)) || content.includes(`<@!${botId}>`);
}

export function stripBotMention(content: string, botId: string): string {
  return content
    .split(mentionUser(botId))
    .join('')
    .split(`<@!${botId}>`)
    .join('')
    .trim();
}

export async function isReplyToBot(message: Message, client: Client): Promise<boolean> {
  if (!message.reference?.messageId || !client.user) return false;
  try {
    const referenced = await message.fetchReference();
    return referenced.author.id === client.user.id;
  } catch (err) {
    log.debug('could not resolve replied message:', err);
    return false;
  }
}

export async function handleReplyMentionMessage(
  message: Message,
  client: Client,
  cfg: AppConfig,
  router: LilyAiRouter = createLilyRouter(cfg),
  chatStore: ChatTopicStore | null = createChatTopicStore(cfg),
): Promise<void> {
  if (message.author.bot) return;
  if (message.channel.type === ChannelType.DM) return;

  const botId = client.user?.id;
  if (!botId) return;

  const mentioned = hasBotMention(message.content, botId);
  const replied = mentioned ? false : await isReplyToBot(message, client);
  if (!mentioned && !replied) return;

  const prompt = stripBotMention(message.content, botId);
  if (!prompt) return;

  try {
    const channel = message.channel;
    if ('sendTyping' in channel && typeof channel.sendTyping === 'function') {
      await channel.sendTyping().catch(() => undefined);
    }

    const answer = await askWithPersistentChat(router, chatStore, {
      discordUserId: message.author.id,
      prompt,
    });
    await replyToMessage(message, answer);
  } catch (err) {
    log.error('reply/mention message failed for user %s:', message.author.id, err);
    await replyToMessage(
      message,
      renderTemplate('error', { reason: 'could not reach LilyAi router' }),
    ).catch((replyErr: unknown) => {
      log.warn('reply/mention error reply failed:', replyErr);
    });
  }
}

export function registerReplyMentionHandler(client: Client, cfg: AppConfig): void {
  const router = createLilyRouter(cfg);
  const chatStore = createChatTopicStore(cfg);
  client.on('messageCreate', (message: Message) => {
    if (message.author.bot || message.channel.type === ChannelType.DM) return;
    void handleReplyMentionMessage(message, client, cfg, router, chatStore).catch(
      (err: unknown) => {
        log.error('reply/mention handler failed:', err);
      },
    );
  });
}
