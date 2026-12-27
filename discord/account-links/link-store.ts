// Persistent Discord ↔ uma.moe trainer account links stored in Turso.

import type { Row } from '@libsql/client';
import type { AppConfig } from '../../app-runtime/config';
import { ensureTursoSchema } from '../../integration/turso/turso-schema';
import { getTursoClient } from '../../integration/turso/turso-client';

export interface AccountLink {
  discordUserId: string;
  trainerId: string;
  trainerName: string;
  linkedAt: string;
}

export type LinkAccountStatus = 'created' | 'updated' | 'unchanged';

export type LinkAccountResult =
  | {
      ok: true;
      status: LinkAccountStatus;
      link: AccountLink;
      /** Previous trainer ID when this Discord user relinked to a new trainer. */
      replacedTrainerId?: string;
    }
  | {
      ok: false;
      reason: 'trainer_already_linked';
      existing: AccountLink;
    };

export interface LinkAccountInput {
  discordUserId: string;
  trainerId: string;
  trainerName: string;
}

function rowToLink(row: Row): AccountLink {
  return {
    discordUserId: String(row.discord_user_id),
    trainerId: String(row.trainer_id),
    trainerName: String(row.trainer_name),
    linkedAt: String(row.linked_at),
  };
}

function normalizeInput(input: LinkAccountInput): LinkAccountInput {
  const discordUserId = input.discordUserId.trim();
  const trainerId = input.trainerId.trim();
  const trainerName = input.trainerName.trim();
  if (!discordUserId) throw new Error('discordUserId is required');
  if (!trainerId) throw new Error('trainerId is required');
  if (!trainerName) throw new Error('trainerName is required');
  return { discordUserId, trainerId, trainerName };
}

async function readyClient(cfg: AppConfig) {
  const client = getTursoClient(cfg);
  await ensureTursoSchema(client);
  return client;
}

export async function getAccountLinkByDiscordUser(
  cfg: AppConfig,
  discordUserId: string,
): Promise<AccountLink | null> {
  const client = await readyClient(cfg);
  const result = await client.execute({
    sql: `SELECT discord_user_id, trainer_id, trainer_name, linked_at
          FROM account_links WHERE discord_user_id = ? LIMIT 1`,
    args: [discordUserId.trim()],
  });
  return result.rows[0] ? rowToLink(result.rows[0]) : null;
}

export async function getAccountLinkByTrainerId(
  cfg: AppConfig,
  trainerId: string,
): Promise<AccountLink | null> {
  const client = await readyClient(cfg);
  const result = await client.execute({
    sql: `SELECT discord_user_id, trainer_id, trainer_name, linked_at
          FROM account_links WHERE trainer_id = ? LIMIT 1`,
    args: [trainerId.trim()],
  });
  return result.rows[0] ? rowToLink(result.rows[0]) : null;
}

export async function getTrainerIdForDiscordUser(
  cfg: AppConfig,
  discordUserId: string,
): Promise<string | null> {
  return (await getAccountLinkByDiscordUser(cfg, discordUserId))?.trainerId ?? null;
}

export async function getDiscordUserForTrainerId(
  cfg: AppConfig,
  trainerId: string,
): Promise<string | null> {
  return (await getAccountLinkByTrainerId(cfg, trainerId))?.discordUserId ?? null;
}

export async function linkAccount(
  cfg: AppConfig,
  input: LinkAccountInput,
): Promise<LinkAccountResult> {
  const normalized = normalizeInput(input);
  const client = await readyClient(cfg);

  const existingResult = await client.execute({
    sql: `SELECT discord_user_id, trainer_id, trainer_name, linked_at
          FROM account_links WHERE discord_user_id = ? LIMIT 1`,
    args: [normalized.discordUserId],
  });
  const existingRow = existingResult.rows[0];
  const existing = existingRow ? rowToLink(existingRow) : null;

  if (existing && existing.trainerId === normalized.trainerId) {
    if (existing.trainerName === normalized.trainerName) {
      return { ok: true, status: 'unchanged', link: existing };
    }
    await client.execute({
      sql: `UPDATE account_links SET trainer_name = ? WHERE discord_user_id = ?`,
      args: [normalized.trainerName, normalized.discordUserId],
    });
    return {
      ok: true,
      status: 'unchanged',
      link: { ...existing, trainerName: normalized.trainerName },
    };
  }

  const ownerResult = await client.execute({
    sql: `SELECT discord_user_id, trainer_id, trainer_name, linked_at
          FROM account_links WHERE trainer_id = ? LIMIT 1`,
    args: [normalized.trainerId],
  });
  const ownerRow = ownerResult.rows[0];
  if (ownerRow) {
    return {
      ok: false,
      reason: 'trainer_already_linked',
      existing: rowToLink(ownerRow),
    };
  }

  const linkedAt = new Date().toISOString();
  const link: AccountLink = {
    discordUserId: normalized.discordUserId,
    trainerId: normalized.trainerId,
    trainerName: normalized.trainerName,
    linkedAt,
  };

  try {
    if (existing) {
      await client.execute({
        sql: `UPDATE account_links
              SET trainer_id = ?, trainer_name = ?, linked_at = ?
              WHERE discord_user_id = ?`,
        args: [
          link.trainerId,
          link.trainerName,
          link.linkedAt,
          link.discordUserId,
        ],
      });
      return {
        ok: true,
        status: 'updated',
        link,
        replacedTrainerId: existing.trainerId,
      };
    }

    await client.execute({
      sql: `INSERT INTO account_links
              (discord_user_id, trainer_id, trainer_name, linked_at)
            VALUES (?, ?, ?, ?)`,
      args: [
        link.discordUserId,
        link.trainerId,
        link.trainerName,
        link.linkedAt,
      ],
    });
    return { ok: true, status: 'created', link };
  } catch (err) {
    // Handle a unique trainer_id race by reporting the winning link.
    const retryOwner = await client.execute({
      sql: `SELECT discord_user_id, trainer_id, trainer_name, linked_at
            FROM account_links WHERE trainer_id = ? LIMIT 1`,
      args: [normalized.trainerId],
    });
    const retryRow = retryOwner.rows[0];
    if (retryRow) {
      return {
        ok: false,
        reason: 'trainer_already_linked',
        existing: rowToLink(retryRow),
      };
    }
    throw err;
  }
}

export async function unlinkAccount(
  cfg: AppConfig,
  discordUserId: string,
): Promise<AccountLink | null> {
  const userId = discordUserId.trim();
  const existing = await getAccountLinkByDiscordUser(cfg, userId);
  if (!existing) return null;

  const client = await readyClient(cfg);
  await client.execute({
    sql: `DELETE FROM account_links WHERE discord_user_id = ?`,
    args: [userId],
  });
  return existing;
}
