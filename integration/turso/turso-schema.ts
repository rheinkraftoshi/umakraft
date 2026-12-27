// Turso (libSQL) schema for persistent account links, chat memory, and cache entries.

import type { Client } from '@libsql/client';

export const TURSO_SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS account_links (
    discord_user_id TEXT PRIMARY KEY,
    trainer_id TEXT NOT NULL UNIQUE,
    trainer_name TEXT NOT NULL,
    linked_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS chat_topics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_user_id TEXT NOT NULL,
    topic TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (discord_user_id, topic)
  )`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    topic_id INTEGER NOT NULL REFERENCES chat_topics(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_chat_messages_topic_id
    ON chat_messages(topic_id, id)`,
  `CREATE TABLE IF NOT EXISTS cache_entries (
    cache_key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT
  )`,
];

export async function ensureTursoSchema(client: Client): Promise<void> {
  await client.batch([...TURSO_SCHEMA_STATEMENTS], 'write');
}
