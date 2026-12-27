import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { UmamoeClient } from '../../integration/umamoe/umamoe-client';
import type { FanGainPeriod } from '../../integration/umamoe/fan-gain';
import { buildFanLeaderboard } from '../../integration/umamoe/fan-leaderboard';

const log = Logger('discord');

const PERIOD_LABELS: Record<FanGainPeriod, string> = {
  daily: 'Daily fan gain',
  weekly: 'Weekly fan gain',
  monthly: 'Monthly fan gain',
};

const PERIOD_COLORS: Record<FanGainPeriod, number> = {
  daily: 0x5865f2,
  weekly: 0x9b59b6,
  monthly: 0x57f287,
};

export const leaderboardCommand = new SlashCommandBuilder()
  .setName('leaderboard')
  .setDescription('Show the circle fan-gain leaderboard, highest gain first.')
  .addStringOption((o) =>
    o
      .setName('period')
      .setDescription('Fan gain period (default: Daily fan gain).')
      .setRequired(false)
      .addChoices(
        { name: 'Daily fan gain', value: 'daily' },
        { name: 'Weekly fan gain', value: 'weekly' },
        { name: 'Monthly fan gain', value: 'monthly' },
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

export async function executeLeaderboardCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  const period =
    (interaction.options.getString('period') as FanGainPeriod | null) ?? 'daily';

  await interaction.deferReply();

  try {
    const client = new UmamoeClient(cfg);
    const { circle, members } = await client.fetchCircle(cfg.umaMoe.circleId);
    const board = buildFanLeaderboard(members, period);

    if (board.entries.length === 0) {
      await interaction.editReply(
        `No active members found in circle ${escapeMarkdown(circle.name)}.`,
      );
      return;
    }

    const lines = board.entries.map((entry) => {
      const name = escapeMarkdown(entry.trainerName?.trim() || 'Unknown trainer');
      return `${entry.rank}. **${name}** — \`${entry.viewerId}\` — **${formatGain(entry.gain)}**`;
    });

    const embed = new EmbedBuilder()
      .setTitle(`${escapeMarkdown(circle.name)} — ${PERIOD_LABELS[period]} leaderboard`)
      .setDescription(lines.join('\n'))
      .setColor(PERIOD_COLORS[period]);

    const footerParts = [
      `Circle ${circle.circle_id}`,
      `${board.entries.length} active members`,
    ];
    if (
      board.year !== null &&
      board.month !== null &&
      board.startDay !== null &&
      board.endDay !== null
    ) {
      const range =
        board.startDay === board.endDay
          ? formatDate(board.year, board.month, board.startDay)
          : `${formatDate(board.year, board.month, board.startDay)} → ${formatDate(
              board.year,
              board.month,
              board.endDay,
            )}`;
      footerParts.push(range);
    }
    embed.setFooter({ text: footerParts.join(' • ') });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('leaderboard command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not load leaderboard (｡•́︿•̀｡): ${message}`);
  }
}
