import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { UmamoeClient } from '../../integration/umamoe/umamoe-client';
import {
  getFanGain,
  type FanGainPeriod,
} from '../../integration/umamoe/fan-gain';
import { getTrainerIdForDiscordUser } from '../account-links/link-store';

const log = Logger('discord');

const PERIOD_LABELS: Record<FanGainPeriod, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

const PERIOD_COLORS: Record<FanGainPeriod, number> = {
  daily: 0x5865f2,
  weekly: 0x9b59b6,
  monthly: 0x57f287,
};

export const fanGainCommand = new SlashCommandBuilder()
  .setName('fan_gain')
  .setDescription('Show an uma.moe member fan gain for a day, week, or month.')
  .addStringOption((o) =>
    o
      .setName('viewer_id')
      .setDescription('uma.moe viewer ID (defaults to your linked trainer)')
      .setRequired(false)
      .setMinLength(1)
      .setMaxLength(20),
  )
  .addStringOption((o) =>
    o
      .setName('period')
      .setDescription('Fan gain period (default: Daily).')
      .setRequired(false)
      .addChoices(
        { name: 'Daily', value: 'daily' },
        { name: 'Weekly', value: 'weekly' },
        { name: 'Monthly', value: 'monthly' },
      ),
  );

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|>~]/g, '\\$&');
}

function formatGain(gain: number): string {
  const sign = gain > 0 ? '+' : '';
  return `${sign}${gain.toLocaleString('en-US')}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export async function executeFanGainCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  const viewerIdInput = interaction.options.getString('viewer_id')?.trim() ?? '';
  const period =
    (interaction.options.getString('period') as FanGainPeriod | null) ?? 'daily';

  await interaction.deferReply();

  try {
    let viewerId = viewerIdInput;
    if (!viewerId) {
      const linkedTrainerId = await getTrainerIdForDiscordUser(cfg, interaction.user.id);
      if (!linkedTrainerId) {
        await interaction.editReply(
          'Please provide a `viewer_id` or link your account first with `/link`.',
        );
        return;
      }
      viewerId = linkedTrainerId.trim();
    }

    if (!/^\d+$/.test(viewerId)) {
      await interaction.editReply('Please provide a numeric uma.moe viewer ID.');
      return;
    }

    const client = new UmamoeClient(cfg);
    const { circle, members } = await client.fetchCircle(cfg.umaMoe.circleId);
    const member = members.find((m) => String(m.viewer_id) === viewerId);

    if (!member) {
      await interaction.editReply(
        `Viewer \`${viewerId}\` was not found in circle ${escapeMarkdown(circle.name)}.`,
      );
      return;
    }

    const summary = getFanGain(member, period);
    const displayName = escapeMarkdown(member.trainer_name?.trim() || 'Unknown trainer');

    if (!summary) {
      await interaction.editReply(
        `No recorded fan data for **${displayName}** this month.`,
      );
      return;
    }

    const range =
      summary.startDay === summary.endDay
        ? formatDate(summary.year, summary.month, summary.startDay)
        : `${formatDate(summary.year, summary.month, summary.startDay)} → ${formatDate(
            summary.year,
            summary.month,
            summary.endDay,
          )}`;

    const embed = new EmbedBuilder()
      .setTitle(`${displayName} — ${PERIOD_LABELS[period]} fan gain`)
      .setDescription(`**${formatGain(summary.gain)}** fans`)
      .setColor(PERIOD_COLORS[period])
      .addFields({ name: 'Period', value: range, inline: true })
      .setFooter({
        text: `Viewer ${member.viewer_id} • Circle ${circle.circle_id}`,
      });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('fan_gain command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not load fan gain (｡•́︿•̀｡): ${message}`);
  }
}
