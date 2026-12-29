'use strict';
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const { config, snowflake } = require('./lib/ask');
const { data } = require('./commands/ask');

async function deploy(env = process.env, args = process.argv.slice(2)) {
  const commands = [data.toJSON()];
  if (!args.includes('--apply')) {
    console.log(JSON.stringify(commands, null, 2));
    console.log('Preview only; no command registration.');
    return false;
  }
  const cfg = config(env);
  if (env.DISCORD_PREVIEW_ENABLED !== 'yes' || !env.DISCORD_TOKEN ||
      !snowflake(env.CLIENT_ID) || !cfg.guild || !cfg.channel || !cfg.user) {
    console.error('Preview configuration incomplete; no command registration.');
    return false;
  }
  // Guild route only. PUT will replace this app's commands in this test guild.
  // Never change existing global commands as part of this preview.
  await new REST({ version: '10' }).setToken(env.DISCORD_TOKEN)
    .put(Routes.applicationGuildCommands(env.CLIENT_ID, env.DISCORD_GUILD_ID), { body: commands });
  return true;
}
if (require.main === module) deploy().catch(() => {
  console.error('Command registration failed. Details omitted.');
  process.exitCode = 1;
});
module.exports = { deploy };
