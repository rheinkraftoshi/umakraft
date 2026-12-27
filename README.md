# Umakraft ✧

Lily's multi-platform AI & integration hub — uma.moe sync, Discord gateway, and an autonomous agent core.

## Structure

```
Umakraft/
├── package.json / tsconfig.json
├── .env.example
├── index.ts                # boots everything, wires the event bus
├── app-runtime/            # typed env reader, event bus, logger
├── discord/                # Discord gateway, commands, events, API client
│   ├── gateway.ts
│   ├── discord-client.ts
│   ├── commands/           # slash command definitions
│   └── events/             # discord.js event handlers
├── agent-loop/             # autonomous agent loop
└── integration/            # external service adapters
    └── umamoe/             # umamoe-client.ts
```

## Run

```bash
cp .env.example .env   # add at minimum UMA_MOE_API_KEY + DISCORD_BOT_TOKEN
npm install
npm run dev            # or: npm run build && npm start
```

## Roadmap / ideas

- [ ] Confirm uma.moe exact endpoint + auth header, replace `fetchBatch()` stub
- [ ] Forward agent `act()` to the Discord gateway (bus event `agent.announce`)
- [ ] Persistent cache (sqlite or json) so restarts don't lose sync history
