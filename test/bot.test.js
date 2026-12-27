// Runs the bot's handlers against stand-ins for Discord and Gemini: no tokens, network or npm install needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

let prompts = [];
let generate = async () => 'hello';

class Command {
	setName(name) { this.name = name; return this; }
	setDescription() { return this; }
	addStringOption(build) {
		const option = { setName: () => option, setDescription: () => option, setRequired: () => option, setMaxLength: () => option };
		build(option);
		return this;
	}
}
const fakes = {
	'discord.js': { Events: { MessageCreate: 'messageCreate' }, SlashCommandBuilder: Command },
	'@google/generative-ai': {
		GoogleGenerativeAI: class {
			getGenerativeModel() {
				return {
					generateContent: async prompt => {
						prompts.push(prompt);
						const text = await generate();
						return { response: { text: () => text } };
					},
				};
			}
		},
	},
};
const load = Module._load;
Module._load = function (request, ...rest) { return fakes[request] || load.call(this, request, ...rest); };

process.env.DISCORD_CHANNEL_ID = 'chat';

/* The handlers keep their files next to themselves, so each test works on a copy. */
function bot() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discord-bot-'));
	test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
	for (const file of ['events/messageCreate.js', 'commands/remember.js']) {
		fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
		fs.copyFileSync(path.join(__dirname, '..', file), path.join(dir, file));
	}
	prompts = [];
	generate = async () => 'hello';
	return {
		dir,
		chat: require(path.join(dir, 'events/messageCreate.js')),
		remember: require(path.join(dir, 'commands/remember.js')),
	};
}

function message(content, extra = {}) {
	const sent = [];
	return {
		sent,
		channelId: 'chat',
		content,
		system: false,
		author: { bot: false, username: 'sam' },
		member: null,
		client: { user: { username: 'Botty' } },
		channel: { sendTyping: async () => {}, send: async o => sent.push(o) },
		reply: async o => sent.push(o),
		...extra,
	};
}

test('ignores other channels, bots and messages with no text', async () => {
	const { chat } = bot();
	for (const m of [message('hi', { channelId: 'other' }), message('hi', { author: { bot: true, username: 'b' } }), message('   ')]) {
		await chat.execute(m);
		assert.deepEqual(m.sent, []);
	}
	assert.equal(prompts.length, 0);
});

test('splits long answers and never pings anyone', async () => {
	const { chat } = bot();
	generate = async () => '@everyone ' + 'x'.repeat(4500);
	const m = message('tell me a lot');
	await chat.execute(m);
	assert.equal(m.sent.length, 3);
	for (const part of m.sent) {
		assert.ok(part.content.length <= 2000);
		assert.deepEqual(part.allowedMentions, { parse: [], repliedUser: false });
	}
});

test('sends what it was asked to remember, and the recent conversation', async () => {
	const { chat, remember } = bot();
	const replies = [];
	await remember.execute({ deferReply: async () => {}, editReply: async r => replies.push(r), options: { getString: () => 'Sam likes tea' } });
	await chat.execute(message('first question'));
	await chat.execute(message('second question'));
	assert.match(replies[0], /Sam likes tea/);
	assert.match(prompts[1], /Sam likes tea/);
	assert.match(prompts[1], /sam: first question/);
	assert.match(prompts[1], /Botty: hello/);
});

test('retries a failed request, then stays quiet rather than leak the error', async t => {
	const { chat } = bot();
	t.mock.method(console, 'error', () => {});
	generate = async () => { throw new Error('key=SECRET'); };
	const m = message('hi');
	await chat.execute(m);
	assert.equal(prompts.length, 3);
	assert.deepEqual(m.sent, []);
});

test('two people writing at once both stay in the history', async () => {
	const { chat } = bot();
	generate = () => new Promise(done => setTimeout(() => done('hello'), 20));
	await Promise.all(['one', 'two', 'three'].map(text => chat.execute(message(text))));
	await chat.execute(message('last'));
	for (const text of ['one', 'two', 'three']) assert.match(prompts.at(-1), new RegExp(`sam: ${text}`));
});
