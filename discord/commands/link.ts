import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { UmamoeClient } from '../../integration/umamoe/umamoe-client';
import type { CircleMemberFansMonthly } from '../../integration/umamoe/umamoe-client';
import { linkAccount } from '../account-links/link-store';

const log = Logger('discord');

export const linkCommand = new SlashCommandBuilder()
  .setName('link')
  .setDescription('Link your Discord account to an uma.moe trainer.')
  .addStringOption((o) =>
    o
      .setName('trainer_id')
      .setDescription('uma.moe trainer ID (viewer ID)')
      .setRequired(false)
      .setMinLength(1)
      .setMaxLength(20),
  )
  .addStringOption((o) =>
    o
      .setName('trainer_name')
      .setDescription('Trainer name in the configured circle')
      .setRequired(false)
      .setMinLength(1)
      .setMaxLength(100),
  );

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|>~]/g, '\\$&');
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

function memberName(member: CircleMemberFansMonthly): string | null {
  const name = member.trainer_name?.trim();
  return name ? name : null;
}

export async function executeLinkCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  const trainerIdInput = interaction.options.getString('trainer_id')?.trim() ?? '';
  const trainerNameInput = interaction.options.getString('trainer_name')?.trim() ?? '';

  await interaction.deferReply();

  try {
    if (!trainerIdInput && !trainerNameInput) {
      await interaction.editReply('Please provide a `trainer_id`, a `trainer_name`, or both.');
      return;
    }
    if (trainerIdInput && !/^\d+$/.test(trainerIdInput)) {
      await interaction.editReply('Please provide a numeric uma.moe `trainer_id`.');
      return;
    }

    const client = new UmamoeClient(cfg);
    const { circle, members } = await client.fetchCircle(cfg.umaMoe.circleId);

    let member: CircleMemberFansMonthly | undefined;

    if (trainerIdInput) {
      member = members.find((m) => String(m.viewer_id) === trainerIdInput);
      if (!member) {
        await interaction.editReply(
          `Trainer ID \`${trainerIdInput}\` was not found in circle ${escapeMarkdown(circle.name)}.`,
        );
        return;
      }
      if (trainerNameInput) {
        const actualName = memberName(member);
        if (!actualName || normalizeName(actualName) !== normalizeName(trainerNameInput)) {
          await interaction.editReply(
            `Trainer ID \`${trainerIdInput}\` belongs to **${escapeMarkdown(
              actualName ?? 'Unknown trainer',
            )}**, not **${escapeMarkdown(trainerNameInput)}**.`,
          );
          return;
        }
      }
    } else {
      const matches = members.filter((m) => {
        const name = memberName(m);
        return name !== null && normalizeName(name) === normalizeName(trainerNameInput);
      });
      if (matches.length === 0) {
        await interaction.editReply(
          `Trainer **${escapeMarkdown(
            trainerNameInput,
          )}** was not found in circle ${escapeMarkdown(circle.name)}.`,
        );
        return;
      }
      if (matches.length > 1) {
        const ids = matches.map((m) => `\`${m.viewer_id}\``).join(', ');
        await interaction.editReply(
          `Multiple trainers are named **${escapeMarkdown(
            trainerNameInput,
          )}**. Please use \`trainer_id\` instead: ${ids}`,
        );
        return;
      }
      member = matches[0];
    }

    const resolvedName = memberName(member);
    if (!resolvedName) {
      await interaction.editReply(
        `Trainer ID \`${member.viewer_id}\` has no trainer name in uma.moe data.`,
      );
      return;
    }

    const discordUserId = interaction.user.id;
    const result = linkAccount({
      discordUserId,
      trainerId: String(member.viewer_id),
      trainerName: resolvedName,
    });

    if (!result.ok) {
      await interaction.editReply(
        'That trainer is already linked to another Discord account. Please contact the owner if this is a mistake.',
      );
      return;
    }

    const title =
      result.status === 'unchanged' ? 'Account already linked' : 'Account linked ✧';
    const previousNote =
      result.status === 'updated' && result.replacedTrainerId
        ? `\nPrevious trainer \`${result.replacedTrainerId}\` was replaced.`
        : '';

    const embed = new EmbedBuilder()
      .setTitle(title)
      .setDescription(
        `<@${discordUserId}> ↔ **${escapeMarkdown(result.link.trainerName)}** (\`${result.link.trainerId}\`).${previousNote}`,
      )
      .setColor(result.status === 'unchanged' ? 0x99aab5 : 0x57f287)
      .addFields(
        { name: 'Trainer ID', value: `\`${result.link.trainerId}\``, inline: true },
        { name: 'Trainer name', value: escapeMarkdown(result.link.trainerName), inline: true },
      )
      .setFooter({ text: `Circle ${circle.circle_id}` });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('link command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not link account (｡•́︿•̀｡): ${message}`);
  }
}
