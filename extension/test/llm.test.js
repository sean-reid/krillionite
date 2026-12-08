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

function stubSequence(replies) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    return { ok: true, status: 200, json: async () => reply };
  };
  return calls;
}

const answers = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${i}`);
const textReply = (list, usage = { input_tokens: 0, output_tokens: 0 }) => ({ content: [{ type: 'text', text: JSON.stringify(list) }], usage });

test('retries once when the first list is short and keeps the longer list', async () => {
  const calls = stubSequence([textReply(answers(3, 'a')), textReply(answers(12, 'b'))]);
  const got = await proposeAnswers('retry longer prompt', 'k');
  assert.equal(calls.length, 2);
  assert.equal(got.length, 12);
});

test('keeps the first list when the retry fails', async () => {
  const calls = stubSequence([textReply(answers(8, 'a')), new Error('network down')]);
  const got = await proposeAnswers('retry failure prompt', 'k');
  assert.equal(calls.length, 2);
  assert.equal(got.length, 8);
});

test('does not retry once the budget is spent', async () => {
  const budget = { limitUsd: 1, spentUsd: 0 };
  const calls = stubSequence([textReply(answers(3, 'a'), { input_tokens: 1000000, output_tokens: 0 })]);
  budget.limitUsd = 0.05;
  await proposeAnswers('budget retry prompt', 'k', budget);
  assert.equal(calls.length, 1);
});

test('keeps titles that contain brackets', async () => {
  stubFetch({ content: [{ type: 'text', text: '["Foo [bar]", "Baz"]' }] });
  assert.deepEqual(await proposeAnswers('bracket title prompt', 'k'), ['Foo [bar]', 'Baz']);
});

test('retries a short rule-filtered list and returns only passing answers', async () => {
  const q = 'Name a country whose English name ends in the letter E';
  const mixed = ['Chile', 'Kiribati', 'Tuvalu', 'Greece', 'Nauru', 'Niue', 'Samoa', 'Togo', 'Malawi', 'Oman', 'Mali', 'Iran'];
  const calls = stubSequence([textReply(mixed), textReply(mixed)]);
  const got = await proposeAnswers(q, 'k');
  assert.equal(calls.length, 2);
  assert.ok(got.every((a) => require('../constraints.js').satisfies(q, a)));
  assert.ok(got.includes('Chile') && got.includes('Greece') && !got.includes('Kiribati'));
});
