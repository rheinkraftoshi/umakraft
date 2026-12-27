import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { UmamoeClient } from '../../integration/umamoe/umamoe-client';
import { getCircleStatus } from '../../integration/umamoe/circle-status';

const log = Logger('discord');

export const circleCommand = new SlashCommandBuilder()
  .setName('circle')
  .setDescription('Show the current club rank and gain.');

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|>~]/g, '\\$&');
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export async function executeCircleCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  await interaction.deferReply();

  try {
    const client = new UmamoeClient(cfg);
    const data = await client.fetchCircle(cfg.umaMoe.circleId);
    const status = getCircleStatus(data);

    const rank = status.rank !== null ? `#${formatNumber(status.rank)}` : '—';
    const tier =
      status.tierName !== null
        ? status.tierIndex !== null
          ? `${status.tierName} (${status.tierIndex})`
          : status.tierName
        : status.tierIndex !== null
          ? String(status.tierIndex)
          : '—';
    const gain = status.gain !== null ? `**${formatNumber(status.gain)}** fans` : '—';

    const embed = new EmbedBuilder()
      .setTitle(`${escapeMarkdown(status.name)} — Circle status`)
      .setColor(0x57f287)
      .addFields(
        { name: 'Club rank', value: rank, inline: true },
        { name: 'Club tier', value: tier, inline: true },
        { name: 'Club gain', value: gain, inline: true },
      )
      .setFooter({ text: `Circle ${status.circleId}` });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('circle command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not load circle status (｡•́︿•̀｡): ${message}`);
  }
}
