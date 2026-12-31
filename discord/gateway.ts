// Discord gateway — announces uma.moe sync results and exposes a couple
// of slash commands so the owner can poke the bot.

import { Client, GatewayIntentBits, Partials, REST, Routes } from 'discord.js';
import { AppConfig } from '../app-runtime/config';
import { EventBus } from '../app-runtime/event-bus';
import { Logger } from '../app-runtime/logger';
import { linkCommand } from './commands/link';
import { membersCommand } from './commands/members';
import { fanGainCommand } from './commands/fan-gain';
import { leaderboardCommand } from './commands/leaderboard';
import { circleCommand } from './commands/circle';
import { setRequiredFansCommand } from './commands/set-required-fans';
import { registerReadyEvent } from './events/ready';
import { registerMessageCreateEvent } from './events/message-create';
import { registerInteractionCreateEvent } from './events/interaction-create';
import { sendNotification } from './channel/notify-channel';
import { suppressFanGainTrackerMentions } from './channel/fan-gain-tracker-channel';
import { registerDmHandler } from './Agent/communication/Dm/dm';
import { registerReplyMentionHandler } from './Agent/communication/reply-mention';
import { FanGainTracker } from './Agent/Task/fan-gain-tracker';
import { FanGoalReminder } from './Agent/Task/fan-goal-reminder';
import { closeTursoClient } from '../integration/turso/turso-client';

export class DiscordGateway {
  private log = Logger('discord');
  private client: Client | null = null;
  private rest: REST | null = null;
  private fanGainTracker: FanGainTracker | null = null;
  private fanGoalReminder: FanGoalReminder | null = null;

  constructor(private cfg: AppConfig, private bus: EventBus) {}

  async start(): Promise<void> {
    if (!this.cfg.discord.token) {
      this.log.warn('DISCORD_BOT_TOKEN missing — gateway disabled');
      return;
    }

    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages,
      ],
      partials: [Partials.Channel],
    });
    this.rest = new REST().setToken(this.cfg.discord.token);

    // listen for sync completions → post announcement
    this.bus.on('uma.sync.completed', ({ batch }) => {
      if (!batch.length || !this.client) return;
      const names = batch.slice(0, 5).map((r) => `**${r.name}**`).join(', ');
      void sendNotification(
        this.client,
        this.cfg,
        `✨ *Uma sync* — ${batch.length} new updates: ${names}`,
      );
    });

    registerReadyEvent(this.client, () => this.registerCommands());
    registerMessageCreateEvent(this.client, this.cfg);
    registerDmHandler(this.client, this.cfg);
    registerReplyMentionHandler(this.client, this.cfg);
    registerInteractionCreateEvent(this.client, this.cfg);

    await this.client.login(this.cfg.discord.token);
    await suppressFanGainTrackerMentions(this.client, this.cfg);

    this.fanGainTracker = new FanGainTracker(this.client, this.cfg);
    this.fanGainTracker.start();
    this.fanGoalReminder = new FanGoalReminder(this.client, this.cfg);
    this.fanGoalReminder.start();
  }

  async stop(): Promise<void> {
    this.fanGoalReminder?.stop();
    this.fanGoalReminder = null;
    this.fanGainTracker?.stop();
    this.fanGainTracker = null;
    await this.client?.destroy();
    this.client = null;
    await closeTursoClient(this.cfg);
  }

  private async registerCommands(): Promise<void> {
    const appId = this.client?.application?.id;
    if (!this.rest || !this.cfg.discord.guildId || !appId) return;
    const commands = [
      linkCommand,
      membersCommand,
      fanGainCommand,
      leaderboardCommand,
      circleCommand,
      setRequiredFansCommand,
    ].map((c) => c.toJSON());
    await this.rest.put(Routes.applicationGuildCommands(appId, this.cfg.discord.guildId), {
      body: commands,
    });
    this.log.info('slash commands registered (%d)', commands.length);
  }
}
