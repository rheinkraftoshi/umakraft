import { MessageFlags, type Client, type Interaction } from 'discord.js';
import type { AppConfig } from '../../app-runtime/config';
import { Logger } from '../../app-runtime/logger';
import { executeMembersCommand } from '../commands/members';
import { executeLinkCommand, handleLinkAutocomplete } from '../commands/link';
import { executeFanGainCommand } from '../commands/fan-gain';
import { executeLeaderboardCommand } from '../commands/leaderboard';
import { executeCircleCommand } from '../commands/circle';
import { executeSetRequiredFansCommand } from '../commands/set-required-fans';

const log = Logger('discord');

async function handleInteraction(
  interaction: Interaction,
  cfg: AppConfig,
): Promise<void> {
  if (interaction.isAutocomplete()) {
    if (interaction.commandName === 'link') {
      await handleLinkAutocomplete(interaction, cfg);
    } else {
      await interaction.respond([]).catch(() => undefined);
    }
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  const botCommandsChannelId = cfg.discord.botCommandsChannelId;
  if (!botCommandsChannelId) {
    log.warn('DISCORD_BOT_COMMANDS_CHANNEL missing — slash commands disabled');
    await interaction.reply({
      content: 'Slash commands are not configured yet.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!interaction.guildId || interaction.channelId !== botCommandsChannelId) {
    await interaction.reply({
      content: `Slash commands can only be used in <#${botCommandsChannelId}>.`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  switch (interaction.commandName) {
    case 'members':
      await executeMembersCommand(interaction, cfg);
      break;
    case 'link':
      await executeLinkCommand(interaction, cfg);
      break;
    case 'fan_gain':
      await executeFanGainCommand(interaction, cfg);
      break;
    case 'leaderboard':
      await executeLeaderboardCommand(interaction, cfg);
      break;
    case 'circle':
      await executeCircleCommand(interaction, cfg);
      break;
    case 'set_required_fans':
      await executeSetRequiredFansCommand(interaction, cfg);
      break;
  }
}

export function registerInteractionCreateEvent(client: Client, cfg: AppConfig): void {
  client.on('interactionCreate', (interaction: Interaction) => {
    void handleInteraction(interaction, cfg).catch((err: unknown) => {
      log.error('interaction handler failed:', err);
    });
  });
}
