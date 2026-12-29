'use strict';
require('dotenv').config();
const { Client, Events, GatewayIntentBits } = require('discord.js');
const { config, createAskHandler } = require('./lib/ask');
const { createProvider } = require('./lib/provider');

function start(env = process.env) {
  const cfg = config(env);
  // Never login merely because an old .env is present. Preview requires
  // deliberate opt-in and a single explicitly scoped test user.
  if (env.DISCORD_PREVIEW_ENABLED !== 'yes' || !env.DISCORD_TOKEN ||
      !cfg.guild || !cfg.channel || !cfg.user) {
    console.log('Preview disabled; no Discord login.');
    return null;
  }
  const handler = createAskHandler(cfg, createProvider(env));
  // Slash commands do not need Message Content or Guild Messages intents.
  // Do not auto-load legacy event/command files, or deploy commands on startup.
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.on(Events.InteractionCreate, async interaction => {
    try { await handler(interaction); }
    catch { console.error('Discord interaction failed. Details omitted.'); }
  });
  client.login(env.DISCORD_TOKEN).catch(() => console.error('Discord login failed. Details omitted.'));
  return client;
}
if (require.main === module) start();
module.exports = { start };
