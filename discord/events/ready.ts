// clientReady handler — marks the gateway ready and registers slash commands.

import type { Client } from 'discord.js';
import { Logger } from '../../app-runtime/logger';

const log = Logger('discord');

export function registerReadyEvent(client: Client, onReady: () => Promise<void>): void {
  client.once('clientReady', () => {
    log.info('client ready ✧');
    void onReady();
  });
}
