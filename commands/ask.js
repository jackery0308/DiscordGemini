'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { LIMIT } = require('../lib/ask');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Pilot: ask Gemini only with consent; answer visible only to you.')
    .addStringOption(option => option
      .setName('question')
      .setDescription('Question only; do not include private or personal information.')
      .setRequired(true)
      .setMaxLength(LIMIT))
    .addBooleanOption(option => option
      .setName('consent')
      .setDescription('I agree to send this question to the configured Gemini service if enabled.')
      .setRequired(true)),
};
