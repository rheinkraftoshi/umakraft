// messageCreate handler — lightweight health check responses.

import type { Client, Message } from 'discord.js';
import { AppConfig } from '../../app-runtime/config';

export function registerMessageCreateEvent(client: Client, cfg: AppConfig): void {
  client.on('messageCreate', (msg: Message) => {
    if (msg.author.bot) return;
    if (!cfg.discord.botCommandsChannelId) return;
    if (msg.channelId !== cfg.discord.botCommandsChannelId) return;
    // simple ping → pong for health checks
    if (msg.content === '!ping') void msg.reply('pong (≧◡≦) ♡');
  });
}
