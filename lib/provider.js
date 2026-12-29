'use strict';

const FIXTURE = 'Offline demo: this is a fixed sample answer, not an AI response. No question was sent to Gemini.';
const NO_ANSWER = 'No answer is available. Please try a different question later.';

function createProvider(env, request = globalThis.fetch) {
  if (env.DISCORD_ASK_MODE === 'fixture') return async () => FIXTURE;
  if (env.DISCORD_ASK_MODE !== 'gemini') return null;
  // This attestation is NOT an account/billing verification. Before using it,
  // the operator must independently establish data treatment and eligibility.
  const key = env.Gemini_API_KEY;
  const model = env.GEMINI_MODEL;
  if (env.DISCORD_GEMINI_REVIEWED !== 'yes' || !key ||
      typeof model !== 'string' || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(model)) return null;
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
  return async question => {
    if (typeof question !== 'string' || !question.trim() || question.length > 1000) return NO_ANSWER;
    const res = await request(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: question }] }],
        generationConfig: { maxOutputTokens: 512 },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return NO_ANSWER;
    const data = await res.json();
    const candidate = data?.candidates?.[0];
    if (data?.promptFeedback?.blockReason || !candidate ||
        !['STOP', 'MAX_TOKENS'].includes(candidate.finishReason)) return NO_ANSWER;
    const text = (Array.isArray(candidate.content?.parts) ? candidate.content.parts : [])
      .filter(p => p && p.thought !== true && typeof p.text === 'string')
      .map(p => p.text).join('').trim();
    if (!text) return NO_ANSWER;
    return candidate.finishReason === 'MAX_TOKENS' ? text + '\n\n[Model output limit reached.]' : text;
  };
}

module.exports = { createProvider };
