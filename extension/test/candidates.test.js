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
  const models = { choose: async () => ['Kiribati', 'Greece', 'Atlantis', 'Chile'], propose: async () => ['Atlantis', 'Mozambique'] };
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
