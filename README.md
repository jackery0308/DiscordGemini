# DiscordGemini — explicit-command pilot

This draft replaces automatic chat listening with a single scoped Discord slash command. It is a breaking change for testers: no continuous/shared conversation history and no /remember in the active app. The existing implementations remain as unregistered legacy source for review; their stored files are not read, migrated, or removed.

## Why change this?

- Only an explicit /ask interaction in one configured test guild, channel and pilot user is accepted. The ordinary channel message listener and privileged Message Content intent are not registered.
- Each question is stateless. No nicknames, Discord IDs, other messages, memory files or prior answers are included in the model request. No local question/answer transcript is written. The response is ephemeral in Discord and mentions are disabled; this does not make the response secret from Discord or the model service.
- Explicit consent is required for each question. If scope, consent, provider configuration or private interaction acknowledgement is missing, no model request is made. No automatic retry, one outstanding request per process, safe errors without keys or raw response bodies.
- Discord command registration is a separate operator action, not a side effect of starting the bot.

Discord recommends slash commands where applications can avoid Message Content access. See [Discord's privileged-intent update](https://support-dev.discord.com/hc/en-us/articles/40281523410967-Changes-to-Privileged-Intent-Access-for-Discord-Apps) and [application command docs](https://docs.discord.com/developers/interactions/application-commands).

## Free offline review (no credentials)

Node.js 22+ recommended. Run:

```sh
npm test
```

The tests exercise the actual entry point with fake Discord and Gemini transport; no install, tokens, external requests or account changes are required. They also retain the old legacy handler tests with mocked imports to document previous behaviour. The legacy handler source is archival, not a supported entry point. The retired [Google Generative AI JavaScript SDK](https://github.com/google-gemini/deprecated-generative-ai-js) is deliberately absent from the dependency tree; the active adapter uses built-in fetch instead. No SDK installation is needed for those legacy tests. When dependencies are installed with `npm ci`, `node deploy-commands.js` prints the slash-command definition without registering it, and `node index.js` with no preview opt-in exits without logging in. Do not use real credentials in a test fixture.

## Controlled test-guild rehearsal (not a live rollout)

Only after the app owner approves a separate consenting adult test, use a dedicated Discord test app/guild with known configuration. Copy `.env.example` to a local ignored `.env` and use test-only values. Never commit real credentials. Check any previously tracked environment files and rotate exposed credentials separately if applicable; this draft does not inspect or rewrite repository history.

Set the exact guild, channel and one pilot user ID. Start with `DISCORD_ASK_MODE=fixture` and `DISCORD_PREVIEW_ENABLED=yes`. Fixture mode returns a clearly labeled fixed answer without sending a question to Gemini. Keep the default disabled until all setup is intentional. With the test app installed, first print/review the definition:

```sh
node deploy-commands.js
```

Only when authorized to replace this app's command list in that specific test guild:

```sh
node deploy-commands.js --apply
node index.js
```

The deploy command uses the guild-only route and replaces the app's command list in that test guild. It does not edit global registration. Old globally registered /remember commands may remain visible; this runtime refuses them rather than reading/writing memory. Review/removal of old global commands is a separate authorized action. Do not run this on an existing production app or guild without checking which commands and users would be affected.

Rehearse /ask with a synthetic question and consent=true. Check ordinary messages, consent=false, wrong channel, wrong user, private replies and forced request failure. Verify that no history or memory files are written. Actual Discord registration, gateway login and device/private reply delivery are not validated by the offline tests.

## Gemini processing is separately gated

Do not enable the `gemini` mode simply because a free key works. [Discord's developer policy](https://support-dev.discord.com/hc/en-us/articles/8563934450327-Discord-Developer-Policy) restricts AI training on API message content; [Google's Gemini API terms](https://ai.google.dev/gemini-api/terms) distinguish unpaid processing that may be used for service/ML improvement from approved paid data treatment. Google also restricts its API to professional/business use and adult audiences. Consent within Discord alone is not evidence of eligibility, approved data treatment, or compliance.

Before considering a live provider test, obtain separate explicit owner approval, establish the app/user/region eligibility and permitted data treatment including no training on Discord API content, review disclosures and deletion/request handling, and confirm any cost and limits. Keep fixture mode if these conditions cannot be met without spending or other changes. The `DISCORD_GEMINI_REVIEWED=yes` flag is an operator attestation only, **not** verification of billing, account settings, age, or policy compliance. The code will not activate Cloud Billing or arrange credentials.

Conditional on that separate review, the adapter uses the official [GenerateContent endpoint](https://ai.google.dev/api/generate-content), a deliberately configured model ID, an API key via header, no redirects, one stateless request, a 25-second timeout and bounded output. Its request and response handling are exercised using fake transport, including blocked generation and empty responses. Real Gemini, model availability and real provider data handling are unverified. Avoid sensitive inputs even in approved tests.

## Limitations and next gate

- Single-user pilot only, not a multi-user or hosted service. In-memory concurrency guard is per process, not a distributed rate limit or cost cap.
- The legacy source and data must not be reused without review. The draft does not delete legacy data, change existing commands, or alter account settings.
- No service account, model, payment, login or live message is created by the offline tests. Review the draft and select a separate eligible fixture rehearsal before any rollout.

## Historical acknowledgements

The original repository was based on Yuuusername's [DiscordGPT-Bot](https://github.com/Yuuusername/DiscordGPT-Bot), which acknowledged the earlier OpenAI/Autocode DiscordGPT template. The original MIT license and author attribution remain. This preview is a different, consent-scoped workflow; it does not use an OpenAI GPT-3.5 API or the retired Google SDK.

Active dependencies: [Discord.js](https://discord.js.org/) and [dotenv](https://github.com/motdotla/dotenv). The optional Gemini REST adapter remains gated as described above.
