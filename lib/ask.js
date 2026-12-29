'use strict';

const LIMIT = 1000;
const NOTICE = 'This pilot sends only your question to the configured Gemini service when enabled. Do not submit private or personal information. Replies are visible to you in Discord, not secret from the service.';
const NO_ANSWER = 'No answer is available. Please try a different question later.';
const mentions = { parse: [], repliedUser: false };
const allowed = (i, cfg) => Boolean(cfg.guild && cfg.channel && cfg.user &&
  i.guildId === cfg.guild && i.channelId === cfg.channel && i.user?.id === cfg.user);

const snowflake = value => typeof value === 'string' && /^[0-9]{17,20}$/.test(value);
function config(env) {
  return {
    guild: snowflake(env.DISCORD_GUILD_ID) ? env.DISCORD_GUILD_ID : null,
    channel: snowflake(env.DISCORD_CHANNEL_ID) ? env.DISCORD_CHANNEL_ID : null,
    user: snowflake(env.DISCORD_PILOT_USER_ID) ? env.DISCORD_PILOT_USER_ID : null,
    mode: env.DISCORD_ASK_MODE || 'disabled',
  };
}

function reply(content) {
  return { content, flags: 64, allowedMentions: mentions };
}
function responseText(s) {
  if (typeof s !== 'string' || !s.trim()) return NO_ANSWER;
  const text = s.trim();
  // Discord's 2000 UTF-16 code unit limit. Do not split a surrogate pair.
  if (text.length <= 2000) return text;
  const note = '\n\n[Answer shortened for this preview.]';
  let cut = text.slice(0, 2000 - note.length);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut + note;
}

// Injected provider is called exactly once, without user/channel IDs or history.
// No data files are read or written by this workflow.
function createAskHandler(cfg, answer) {
  let busy = false;
  return async i => {
    if (!i.isChatInputCommand()) return;
    if (i.commandName !== 'ask') {
      // Old globally registered /remember commands may still appear until the
      // operator reviews them. Never execute their old handler.
      if (i.commandName === 'remember') await i.reply(reply('Shared memory is disabled in this preview.'));
      return;
    }
    if (!allowed(i, cfg)) {
      await i.reply(reply('This command is limited to the configured pilot user and channel.'));
      return;
    }
    if (cfg.mode === 'disabled' || typeof answer !== 'function') {
      await i.reply(reply('AI answers are disabled. No question was sent.'));
      return;
    }
    if (i.options.getBoolean('consent') !== true) {
      await i.reply(reply(NOTICE + ' No question was sent.'));
      return;
    }
    const raw = i.options.getString('question');
    const question = typeof raw === 'string' ? raw.trim() : '';
    if (!question || question.length > LIMIT) {
      await i.reply(reply('Enter a question of 1–1000 characters.'));
      return;
    }
    if (busy) {
      await i.reply(reply('A question is already being answered. Please wait.'));
      return;
    }
    busy = true;
    try {
      // Do not initiate the API request unless Discord has accepted a private defer.
      await i.deferReply({ flags: 64 });
      let result;
      try { result = await answer(question); }
      catch { result = NO_ANSWER; }
      await i.editReply({ content: responseText(result), allowedMentions: mentions });
    } finally {
      busy = false;
    }
  };
}

module.exports = { config, createAskHandler, LIMIT, snowflake };
