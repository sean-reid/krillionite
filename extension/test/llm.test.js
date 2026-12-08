const test = require('node:test');
const assert = require('node:assert/strict');
const { proposeAnswers, MODEL, INSTRUCTIONS } = require('../llm.js');

function stubFetch(reply) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { ok: true, status: 200, json: async () => reply };
  };
  return calls;
}

test('sends the model, a generous token ceiling and the 25-answer instruction', async () => {
  const calls = stubFetch({ content: [{ type: 'text', text: '["Dace"]' }] });
  await proposeAnswers('request shape prompt', 'test-key');
  const [call] = calls;
  assert.equal(call.body.model, MODEL);
  assert.equal(call.body.max_tokens, 4000);
  assert.deepEqual(call.body.thinking, { type: 'disabled' });
  assert.equal(call.body.system, INSTRUCTIONS);
  assert.match(INSTRUCTIONS, /Give 25 distinct answers/);
  assert.equal(call.headers['x-api-key'], 'test-key');
});

test('parses a JSON array of answers from the text block', async () => {
  stubFetch({ content: [{ type: 'thinking', thinking: '...' }, { type: 'text', text: 'Here: ["Dace", " Tegu ", 3, ""]' }] });
  const got = await proposeAnswers('parse prompt', 'k');
  assert.deepEqual(got, ['Dace', 'Tegu']);
});

test('returns no answers when the reply has no text block', async () => {
  stubFetch({ content: [{ type: 'thinking', thinking: '...' }] });
  assert.deepEqual(await proposeAnswers('no text prompt', 'k'), []);
});

test('costs a reply from its reported token usage', () => {
  const { costUsd, PRICE_PER_MTOK } = require('../llm.js');
  const cost = costUsd({ input_tokens: 1000000, output_tokens: 1000000 });
  assert.equal(cost, PRICE_PER_MTOK.input + PRICE_PER_MTOK.output);
});

test('adds each reply cost to the budget', async () => {
  const ten = JSON.stringify(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
  stubFetch({ content: [{ type: 'text', text: ten }], usage: { input_tokens: 1000000, output_tokens: 0 } });
  const budget = { limitUsd: 1, spentUsd: 0 };
  await proposeAnswers('budget add prompt', 'k', budget);
  assert.equal(budget.spentUsd, require('../llm.js').PRICE_PER_MTOK.input);
});

test('makes no call once the budget is spent', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return { ok: true, json: async () => ({}) }; };
  const got = await proposeAnswers('spent prompt', 'k', { limitUsd: 1, spentUsd: 1 });
  assert.deepEqual(got, []);
  assert.equal(called, false);
});

test('model instructions require every letter and length rule to hold', () => {
  assert.match(INSTRUCTIONS, /letter and length rule/);
});

test('takes the answer array when the reply has prose around it', async () => {
  stubFetch({ content: [{ type: 'text', text: 'Here are answers [see notes]: ["Greece", "Chile"] and more [x].' }] });
  assert.deepEqual(await proposeAnswers('prose around prompt', 'k'), ['Greece', 'Chile']);
});
