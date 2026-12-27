const { Events } = require('discord.js');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('node:fs/promises');
const path = require('node:path');

const genAI = new GoogleGenerativeAI(process.env.Gemini_API_KEY);
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const historyFile = path.join(__dirname, 'history.json');
const memoryFile = path.join(__dirname, '..', 'commands', 'memoryBank.json');
const HISTORY_LENGTH = 20;
const DISCORD_LIMIT = 2000;

async function readList(file) {
	try {
		const list = JSON.parse(await fs.readFile(file, 'utf8'));
		return Array.isArray(list) ? list : [];
	} catch (error) {
		if (error.code !== 'ENOENT') console.error(error);
		return [];
	}
}

/* Someone else may have been answered while Gemini was thinking, so the file is read again
   here, and only one update runs at a time. */
let saving = Promise.resolve();
function saveHistory(...entries) {
	saving = saving.then(async () => {
		const history = [...await readList(historyFile), ...entries].slice(-HISTORY_LENGTH);
		await fs.writeFile(historyFile, JSON.stringify(history));
	}).catch(console.error);
	return saving;
}

/* Discord refuses messages over 2000 characters, so long answers go out in pieces. */
function split(text) {
	const parts = [];
	while (text.length > DISCORD_LIMIT) {
		let cut = text.lastIndexOf('\n', DISCORD_LIMIT);
		if (cut < DISCORD_LIMIT / 2) cut = DISCORD_LIMIT;
		parts.push(text.slice(0, cut));
		text = text.slice(cut).replace(/^\n/, '');
	}
	if (text.trim()) parts.push(text);
	return parts;
}

function buildPrompt(botName, memory, history, speaker, text) {
	return [
		`You are ${botName}, a friendly chat bot in a Discord server. Reply to the last message only.`,
		memory.length ? 'Things you were asked to remember:\n' + memory.map(m => '- ' + m.content).join('\n') : '',
		history.length ? 'Recent conversation:\n' + history.map(h => `${h.name}: ${h.content}`).join('\n') : '',
		`${speaker}: ${text}`,
	].filter(Boolean).join('\n\n');
}

module.exports = {
	name: Events.MessageCreate,
	async execute(message) {
		if (message.channelId !== process.env.DISCORD_CHANNEL_ID || message.author.bot || message.system) return;
		const speaker = message.member?.nickname || message.author.username;
		const text = message.content.slice(0, 1000);
		if (!text.trim()) return;	// images or stickers only

		const memory = (await readList(memoryFile)).filter(m => m?.content && !m.content.startsWith('You need to remember'));
		const history = (await readList(historyFile)).filter(h => h && h.name && h.content);
		const botName = message.client.user.username;

		let answer;
		for (let attempt = 1; attempt <= 3 && !answer; attempt++) {
			try {
				await message.channel.sendTyping();
				const model = genAI.getGenerativeModel({ model: MODEL });
				const { response } = await model.generateContent(buildPrompt(botName, memory, history, speaker, text));
				answer = response.promptFeedback?.blockReason
					? "I can't answer that one. Please try asking differently."
					: response.text();
			} catch (error) {
				console.error(error);
			}
		}
		if (!answer) return;

		await saveHistory({ name: speaker, content: text }, { name: botName, content: answer.slice(0, 1000) });

		const parts = split(answer);
		for (let i = 0; i < parts.length; i++) {
			// model output must never ping @everyone, roles or people
			const options = { content: parts[i], allowedMentions: { parse: [], repliedUser: false } };
			await (i === 0 ? message.reply(options) : message.channel.send(options));
		}
	},
};
