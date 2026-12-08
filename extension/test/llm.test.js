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

test('sends the model, the 6000 token budget and the 25-answer instruction', async () => {
  const calls = stubFetch({ content: [{ type: 'text', text: '["Dace"]' }] });
  await proposeAnswers('request shape prompt', 'test-key');
  const [call] = calls;
  assert.equal(call.body.model, MODEL);
  assert.equal(call.body.max_tokens, 6000);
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
