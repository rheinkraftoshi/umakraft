// ─────────────────────────────────────────────────────────────
// Umakraft entry point — boots all modules, wires the bus, and
// runs the autonomous agent loop.
// ─────────────────────────────────────────────────────────────

import dns from 'node:dns';
import { Logger } from './app-runtime/logger';
import { EventBus } from './app-runtime/event-bus';
import { Config } from './app-runtime/config';
import { UmamoeClient } from './integration/umamoe/umamoe-client';
import { DiscordGateway } from './discord/gateway';
import { AgentLoop } from './agent-loop/loop';
import { startHealthServer } from './app-runtime/health-server';
import { startSelfPing } from './app-runtime/self-ping';

// Prefer IPv4 for outbound requests (some hosts lack IPv6 routing).
dns.setDefaultResultOrder('ipv4first');

const log = Logger('boot');
const config = Config.load();
const bus = new EventBus();

async function main() {
  log.info('booting Umakraft…');

  // ── 0. Web health server for Render (bind the port before slower boot work)
  const healthServer = await startHealthServer(config.server.port);
  const selfPing = startSelfPing(config);

  // ── 1. Umamoe client / sync: pull fresh anime/chara data into cache
  const umaClient = new UmamoeClient(config);
  umaClient.connect();

  // ── 2. Discord gateway: slash commands, notifications, DMs, and tracker
  const discordGateway = new DiscordGateway(config, bus);
  await discordGateway.start();

  // ── 3. Agent loop: autonomous wake → think → act → observe
  const agent = new AgentLoop(config, bus);
  if (config.agentWakeMs > 0) {
    agent.start();
  } else {
    log.info('agent loop disabled (AGENT_WAKE_MS=0)');
  }

  log.info('all systems up ✧');

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info(`shutting down (${signal})…`);
    selfPing.stop();
    agent.stop();
    await discordGateway.stop().catch((err: unknown) => {
      log.warn('Discord gateway stop failed:', err);
    });
    await healthServer.close().catch((err: unknown) => {
      log.warn('health server close failed:', err);
    });
    process.exit(0);
  };

  // keep process alive
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  log.error('fatal boot error:', err);
  process.exit(1);
});
