import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import {
  DEFAULT_REQUIRED_FANS,
  writeRequiredFansGoal,
} from '../Agent/Task/required-fans-store';

const log = Logger('discord');

export const setRequiredFansCommand = new SlashCommandBuilder()
  .setName('set_required_fans')
  .setDescription('Set the required monthly fan gain each member must reach before tally.')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addIntegerOption((o) =>
    o
      .setName('value')
      .setDescription('Required monthly fans per member (default: 150,000,000).')
      .setRequired(false)
      .setMinValue(1),
  );

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

export async function executeSetRequiredFansCommand(
  interaction: ChatInputCommandInteraction,
  cfg: AppConfig,
): Promise<void> {
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: 'Only server admins can change the required fans goal.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const input = interaction.options.getInteger('value');
  const requiredFans = input ?? DEFAULT_REQUIRED_FANS;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const goal = await writeRequiredFansGoal(
      cfg,
      requiredFans,
      interaction.user.id,
    );
    const embed = new EmbedBuilder()
      .setTitle('Required fans updated ✧')
      .setDescription(
        `Every active member must reach **${formatNumber(
          goal.requiredFans,
        )}** monthly fan gain before tally.`,
      )
      .addFields(
        {
          name: 'Goal',
          value: `**${formatNumber(goal.requiredFans)}** fans`,
          inline: true,
        },
        {
          name: 'Scope',
          value: 'Per active member (monthly)',
          inline: true,
        },
        {
          name: 'Reminder',
          value: 'Last day, 23:00 JST',
          inline: true,
        },
      )
      .setColor(0x57f287)
      .setFooter({ text: `Circle ${goal.circleId}` });

    await interaction.editReply({ embeds: [embed] });
  } catch (err) {
    log.error('set_required_fans command failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    await interaction.editReply(`Could not save required fans (｡•́︿•̀｡): ${message}`);
  }
}
