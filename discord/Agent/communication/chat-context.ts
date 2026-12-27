// Personalized chat helper: loads a Discord user's recent history from Turso,
// asks LilyAiRouter with that history, and saves the new exchange.

import { Logger } from '../../../app-runtime/logger';
import type { LilyAiRouter, LilyMessage } from '../LilyAi/lily';
import type {
  ChatHistoryMessage,
  ChatTopicStore,
} from '../../../integration/turso/chat-topic-store';

const log = Logger('lily-chat');

const EMPTY_CHAT_REPLY = 'I am here ♡ (´｡• ᵕ •｡`)';

export interface PersistentChatInput {
  discordUserId: string;
  prompt: string;
  topic?: string;
}

function buildSystemPrompt(discordUserId: string): string {
  return [
    'You are Lily, a warm, cheerful anime-girl AI companion and coding assistant.',
    'Use kaomoji naturally and keep replies friendly and helpful.',
    `You are chatting with Discord user ID ${discordUserId}.`,
    'Use the recent conversation history to stay consistent with this user only.',
  ].join(' ');
}

function toRouterHistory(history: ChatHistoryMessage[]): LilyMessage[] {
  return history.map((entry) => ({
    role: entry.role,
    content: entry.content,
  }));
}

export async function askWithPersistentChat(
  router: LilyAiRouter,
  store: ChatTopicStore | null,
  input: PersistentChatInput,
): Promise<string> {
  let history: ChatHistoryMessage[] = [];
  if (store) {
    try {
      history = await store.getHistory(input.discordUserId, { topic: input.topic });
    } catch (err) {
      log.warn('could not load chat history; answering without it:', err);
    }
  }

  const messages: LilyMessage[] = [
    { role: 'system', content: buildSystemPrompt(input.discordUserId) },
    ...toRouterHistory(history),
    { role: 'user', content: input.prompt },
  ];

  const raw = await router.chat(messages);
  const answer = raw.trim() || EMPTY_CHAT_REPLY;

  if (store) {
    try {
      await store.saveExchange({
        discordUserId: input.discordUserId,
        topic: input.topic,
        userMessage: input.prompt,
        assistantMessage: answer,
      });
    } catch (err) {
      log.warn('could not save chat exchange:', err);
    }
  }

  return answer;
}
