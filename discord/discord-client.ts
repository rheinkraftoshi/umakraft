// Discord Client Integration Placeholder
// Created with love by Lily (✿◠‿◠)

import { AppConfig } from '../app-runtime/config';

export class DiscordClient {
  private token: string;

  constructor(config: AppConfig) {
    this.token = config.discord.token;
  }

  public connect(): void {
    console.log("(｡•̀ᴗ-)✧ Discord client connecting...");
  }
}
