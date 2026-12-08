// Candidate source that asks a small Claude model for answers to a prompt.
// Each answer is only kept if it resolves to a real English Wikipedia article,
// so the model proposes and Wikipedia confirms. Results are memoised per prompt.

const MODEL = 'claude-haiku-5-5';
const API = 'https://api.anthropic.com/v1/messages';
const llmMemo = new Map();

const INSTRUCTIONS = `You answer trivia prompts from a daily game, where the rarest correct answer scores
the most. Give 25 distinct answers that are correct for the prompt. Most of them should be obscure:
specialised, regional or technical answers that a typical player would not name first, and not the
famous examples. Every answer must satisfy every letter and length rule in the prompt. Each answer must be the exact title of an English Wikipedia article. Reply with
only a JSON array of strings.`;

// Unverified: taken from a third-party report of Haiku 5.5 pricing, not Anthropic's
// price list. Check the price list before relying on the cap.
const PRICE_PER_MTOK = { input: 0.10, output: 0.50 };
const DEFAULT_LIMIT_USD = 1;

function costUsd(usage) {
  return ((usage.input_tokens || 0) * PRICE_PER_MTOK.input + (usage.output_tokens || 0) * PRICE_PER_MTOK.output) / 1e6;
}

// budget: { limitUsd, spentUsd }. Calls stop once spentUsd reaches limitUsd.
// The budget is updated in place with each call's cost.
// The reply is a JSON array of strings, possibly with prose around it. Try each
// '[' that opens a quoted string and each ']' after it, and keep the first slice
// that parses to an array of strings. Titles may contain brackets.
function parseAnswers(text) {
  for (let start = text.indexOf('["'); start !== -1; start = text.indexOf('["', start + 1)) {
    for (let end = text.indexOf(']', start); end !== -1; end = text.indexOf(']', end + 1)) {
      try {
        const parsed = JSON.parse(text.slice(start, end + 1));
        if (Array.isArray(parsed)) {
          return parsed.filter((s) => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim());
        }
      } catch (err) {
        // not a complete array here; try a longer slice
      }
    }
  }
  return [];
}

async function proposeAnswers(prompt, apiKey, budget = { limitUsd: DEFAULT_LIMIT_USD, spentUsd: 0 }) {
  const key = `${MODEL}:${prompt}`;
  if (llmMemo.has(key)) return llmMemo.get(key);
  if (budget.spentUsd >= budget.limitUsd) return [];
  const requestAnswers = () => (async () => {
    const res = await fetch(API, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        thinking: { type: 'disabled' },
        system: INSTRUCTIONS,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (!res.ok) throw new Error(`model ${res.status}`);
    const data = await res.json();
    budget.spentUsd += costUsd(data.usage || {});
    const text = data.content.find((b) => b.type === 'text')?.text || '[]';
    const constraints = typeof require !== 'undefined' ? require('./constraints.js') : self.KrillionConstraints;
    return parseAnswers(text).filter((a) => constraints.satisfies(prompt, a));
  })();
  const MIN_ANSWERS = 10;
  const load = (async () => {
    const first = await requestAnswers();
    if (first.length >= MIN_ANSWERS || budget.spentUsd >= budget.limitUsd) return first;
    try {
      const second = await requestAnswers();
      return second.length > first.length ? second : first;
    } catch (err) {
      return first;
    }
  })();
  llmMemo.set(key, load.catch((err) => { console.warn("krillionite: model proposals failed", err.message); return []; }));
  return llmMemo.get(key);
}

const llmApi = { proposeAnswers, costUsd, MODEL, INSTRUCTIONS, PRICE_PER_MTOK, DEFAULT_LIMIT_USD };
if (typeof module !== 'undefined') module.exports = llmApi;
if (typeof self !== 'undefined') self.KrillionLLM = llmApi;
