const test = require('node:test');
const assert = require('node:assert/strict');
const { modelCandidates } = require('../candidates.js');
const P = require('../solver.js');

test('model choices outside the rule-passing pool are dropped', async () => {
  const S = {
    listArticleMembers: async () => [],
    wikidataClassMembers: async () => ['Kiribati', 'Greece', 'Chile', 'Niue', 'Belize', 'Suriname', 'Mozambique', 'Ukraine', 'France', 'Singapore', 'Zimbabwe', 'Cape Verde'],
    sitelinkCounts: async (titles) => Object.fromEntries(titles.map((t, i) => [t, 10 + i])),
  };
  const models = { choose: async () => ['Kiribati', 'Greece', 'Atlantide', 'Chile'], propose: async () => ['Mozambique'] };
  const got = await modelCandidates('Name a country whose English name ends in the letter E', S, P, models, 10);
  assert.deepEqual(got.sort(), ['Chile', 'Greece', 'Mozambique']);
});

test('no-key path drops titles that break the prompt rule', async () => {
  const { candidatesFor } = require('../candidates.js');
  const S = {
    listArticleMembers: async () => [],
    wikidataClassMembers: async () => ['Republic of the Congo', 'Chile'],
    wikiSearch: async () => [],
    leads: async () => ({}),
    sitelinkCounts: async (titles) => Object.fromEntries(titles.map((t, i) => [t, 5 + i])),
  };
  const got = await candidatesFor('Name a country whose English name ends in the letter E', S, P, 10);
  assert.deepEqual(got, ['Chile']);
});

test('a large pool keeps its least translated titles for the model', async () => {
  const titles = Array.from({ length: 120 }, (_, i) => `Article ${i}e`);
  const S = {
    listArticleMembers: async () => [],
    wikidataClassMembers: async () => titles,
    sitelinkCounts: async (list) => Object.fromEntries(list.map((t, i) => [t, 5 + Number(t.split(' ')[1].replace('e', ''))])),
  };
  let offered = [];
  const models = { choose: async (p, pool) => { offered = pool; return []; }, propose: async () => [] };
  await modelCandidates('Name an article ending in the letter E', S, P, models, 10);
  assert.equal(offered.length, 80);
  assert.ok(offered.includes('Article 0e'));
  assert.ok(!offered.includes('Article 119e'));
});

test('a failed proposal keeps the pool choices', async () => {
  const S = {
    listArticleMembers: async () => [],
    wikidataClassMembers: async () => ['Greece', 'Chile', 'Niue', 'Belize', 'Suriname', 'Mozambique', 'Ukraine', 'France', 'Singapore', 'Zimbabwe'],
    sitelinkCounts: async (list) => Object.fromEntries(list.map((t, i) => [t, 10 + i])),
  };
  const models = { choose: async () => ['Greece', 'Chile'], propose: async () => { throw new Error('model 429'); } };
  const got = await modelCandidates('Name a country whose English name ends in the letter E', S, P, models, 10);
  assert.deepEqual(got.sort(), ['Chile', 'Greece']);
});
