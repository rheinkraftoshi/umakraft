// Persistent Discord ↔ uma.moe trainer link registry.
// Stored as a small JSON file so links survive restarts without a database.

import fs from 'node:fs';
import path from 'node:path';

export interface AccountLink {
  discordUserId: string;
  /** uma.moe viewer_id / trainer account ID, stored as a decimal string. */
  trainerId: string;
  trainerName: string;
  linkedAt: string;
}

export type LinkAccountResult =
  | {
      ok: true;
      status: 'created' | 'updated' | 'unchanged';
      link: AccountLink;
      replacedTrainerId?: string;
    }
  | {
      ok: false;
      reason: 'trainer_already_linked';
      linkedDiscordUserId: string;
    };

export const ACCOUNT_LINK_STORE_PATH = path.resolve(
  process.cwd(),
  'discord',
  'account-links',
  'account-links.json',
);

function readLinks(): AccountLink[] {
  try {
    const raw = fs.readFileSync(ACCOUNT_LINK_STORE_PATH, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Account link store must contain a JSON array');
    return parsed as AccountLink[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

function writeLinks(links: AccountLink[]): void {
  fs.mkdirSync(path.dirname(ACCOUNT_LINK_STORE_PATH), { recursive: true });
  const tempPath = `${ACCOUNT_LINK_STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(links, null, 2)}\n`, 'utf8');
  fs.renameSync(tempPath, ACCOUNT_LINK_STORE_PATH);
}

export function getAccountLinkByDiscordUser(discordUserId: string): AccountLink | null {
  return readLinks().find((link) => link.discordUserId === discordUserId) ?? null;
}

export function getAccountLinkByTrainerId(trainerId: string): AccountLink | null {
  return readLinks().find((link) => link.trainerId === trainerId) ?? null;
}

export function getTrainerIdForDiscordUser(discordUserId: string): string | null {
  return getAccountLinkByDiscordUser(discordUserId)?.trainerId ?? null;
}

export function getDiscordUserForTrainerId(trainerId: string): string | null {
  return getAccountLinkByTrainerId(trainerId)?.discordUserId ?? null;
}

export function linkAccount(input: {
  discordUserId: string;
  trainerId: string;
  trainerName: string;
}): LinkAccountResult {
  const normalized = {
    discordUserId: input.discordUserId.trim(),
    trainerId: input.trainerId.trim(),
    trainerName: input.trainerName.trim(),
  };
  if (!normalized.discordUserId) throw new Error('discordUserId is required');
  if (!/^\d+$/.test(normalized.trainerId)) throw new Error('trainerId must be numeric');
  if (!normalized.trainerName) throw new Error('trainerName is required');

  const links = readLinks();
  const trainerOwner = links.find(
    (link) =>
      link.trainerId === normalized.trainerId &&
      link.discordUserId !== normalized.discordUserId,
  );
  if (trainerOwner) {
    return {
      ok: false,
      reason: 'trainer_already_linked',
      linkedDiscordUserId: trainerOwner.discordUserId,
    };
  }

  const existing = links.find((link) => link.discordUserId === normalized.discordUserId);

  if (existing && existing.trainerId === normalized.trainerId) {
    if (existing.trainerName === normalized.trainerName) {
      return { ok: true, status: 'unchanged', link: existing };
    }
    const updated: AccountLink = { ...existing, trainerName: normalized.trainerName };
    writeLinks(links.map((link) => (link.discordUserId === existing.discordUserId ? updated : link)));
    return { ok: true, status: 'updated', link: updated };
  }

  const link: AccountLink = {
    ...normalized,
    linkedAt: new Date().toISOString(),
  };

  if (existing) {
    writeLinks(
      links.map((stored) => (stored.discordUserId === normalized.discordUserId ? link : stored)),
    );
    return {
      ok: true,
      status: 'updated',
      link,
      replacedTrainerId: existing.trainerId,
    };
  }

  writeLinks([...links, link]);
  return { ok: true, status: 'created', link };
}

export function unlinkAccount(discordUserId: string): AccountLink | null {
  const links = readLinks();
  const existing = links.find((link) => link.discordUserId === discordUserId) ?? null;
  if (!existing) return null;
  writeLinks(links.filter((link) => link.discordUserId !== discordUserId));
  return existing;
}
