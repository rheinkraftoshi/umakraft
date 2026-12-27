// Persistent per-Discord-user chat topics and message history in Turso.

import type { Client, InStatement, Row } from '@libsql/client';
import type { AppConfig } from '../../app-runtime/config';
import { ensureTursoSchema } from './turso-schema';
import { getTursoClient, hasTursoConfig } from './turso-client';

export const DEFAULT_CHAT_TOPIC = 'default';
export const DEFAULT_CHAT_HISTORY_LIMIT = 20;

export interface ChatTopic {
  id: number;
  discordUserId: string;
  topic: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface ChatHistoryOptions {
  topic?: string;
  limit?: number;
}

export interface ChatExchangeInput {
  discordUserId: string;
  userMessage: string;
  assistantMessage: string;
  topic?: string;
}

function normalizeUserId(discordUserId: string): string {
  const id = discordUserId.trim();
  if (!id) throw new Error('discordUserId is required');
  return id;
}

function normalizeTopic(topic?: string): string {
  const value = topic?.trim() || DEFAULT_CHAT_TOPIC;
  return value.slice(0, 100);
}

function rowToTopic(row: Row): ChatTopic {
  return {
    id: Number(row.id),
    discordUserId: String(row.discord_user_id),
    topic: String(row.topic),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export class ChatTopicStore {
  constructor(private client: Client) {}

  async getTopic(
    discordUserId: string,
    topic = DEFAULT_CHAT_TOPIC,
  ): Promise<ChatTopic | null> {
    const userId = normalizeUserId(discordUserId);
    const topicName = normalizeTopic(topic);
    await ensureTursoSchema(this.client);

    const result = await this.client.execute({
      sql: `SELECT id, discord_user_id, topic, created_at, updated_at
            FROM chat_topics
            WHERE discord_user_id = ? AND topic = ?
            LIMIT 1`,
      args: [userId, topicName],
    });
    return result.rows[0] ? rowToTopic(result.rows[0]) : null;
  }

  async getOrCreateTopic(
    discordUserId: string,
    topic = DEFAULT_CHAT_TOPIC,
  ): Promise<ChatTopic> {
    const userId = normalizeUserId(discordUserId);
    const topicName = normalizeTopic(topic);
    const existing = await this.getTopic(userId, topicName);
    if (existing) return existing;

    const now = new Date().toISOString();
    await this.client.execute({
      sql: `INSERT OR IGNORE INTO chat_topics
              (discord_user_id, topic, created_at, updated_at)
            VALUES (?, ?, ?, ?)`,
      args: [userId, topicName, now, now],
    });

    const created = await this.getTopic(userId, topicName);
    if (!created) throw new Error('Could not create chat topic');
    return created;
  }

  async getHistory(
    discordUserId: string,
    options: ChatHistoryOptions = {},
  ): Promise<ChatHistoryMessage[]> {
    const userId = normalizeUserId(discordUserId);
    const topicName = normalizeTopic(options.topic);
    const requested = Math.floor(options.limit ?? DEFAULT_CHAT_HISTORY_LIMIT);
    const limit = Math.min(Math.max(requested, 1), 100);
    await ensureTursoSchema(this.client);

    const result = await this.client.execute({
      sql: `SELECT m.role AS role, m.content AS content, m.created_at AS created_at
            FROM chat_messages m
            INNER JOIN chat_topics t ON t.id = m.topic_id
            WHERE t.discord_user_id = ? AND t.topic = ?
            ORDER BY m.id DESC
            LIMIT ?`,
      args: [userId, topicName, limit],
    });

    return result.rows
      .map((row) => ({
        role: row.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: String(row.content),
        createdAt: String(row.created_at),
      }))
      .reverse();
  }

  async saveExchange(input: ChatExchangeInput): Promise<void> {
    const userId = normalizeUserId(input.discordUserId);
    const userMessage = input.userMessage.trim();
    const assistantMessage = input.assistantMessage.trim();
    if (!userMessage) throw new Error('userMessage is required');
    if (!assistantMessage) throw new Error('assistantMessage is required');

    const topic = await this.getOrCreateTopic(userId, input.topic);
    const now = new Date().toISOString();
    const statements: InStatement[] = [
      {
        sql: `INSERT INTO chat_messages (topic_id, role, content, created_at)
              VALUES (?, 'user', ?, ?)`,
        args: [topic.id, userMessage, now],
      },
      {
        sql: `INSERT INTO chat_messages (topic_id, role, content, created_at)
              VALUES (?, 'assistant', ?, ?)`,
        args: [topic.id, assistantMessage, now],
      },
      {
        sql: `UPDATE chat_topics SET updated_at = ? WHERE id = ?`,
        args: [now, topic.id],
      },
    ];
    await this.client.batch(statements, 'write');
  }
}

export function createChatTopicStore(cfg: AppConfig): ChatTopicStore | null {
  if (!hasTursoConfig(cfg)) return null;
  return new ChatTopicStore(getTursoClient(cfg));
}
