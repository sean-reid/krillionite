const test = require('node:test');
const assert = require('node:assert/strict');
const { promptTerms, relevance, rankCandidates } = require('../solver.js');

test('promptTerms strips the instruction and trailing punctuation', () => {
  assert.equal(promptTerms('Name a way to prepare potatoes'), 'way to prepare potatoes');
  assert.equal(promptTerms('Name a songbird.'), 'songbird');
});

test('promptTerms drops parenthetical clarifications', () => {
  assert.equal(
    promptTerms('Name something used to hit a ball in a sport (the same tool counts once across sports)'),
    'something used to hit a ball in a sport',
  );
});

test('relevance is the share of prompt content words found in title and lead', () => {
  assert.equal(relevance('Name a songbird', 'Songbird', ''), 1);
  assert.equal(relevance('Name a songbird', 'Wren', 'a songbird of Europe'), 1);
});

test('relevance is zero when the lead does not use any prompt word', () => {
  assert.equal(relevance('Name a songbird', 'Wren', 'a small bird'), 0);
  assert.equal(relevance('Name a songbird', '2021 songbird illness', 'news'), 0);
});

test('rankCandidates orders relevant candidates least-viewed first', () => {
  const pages = [
    { title: 'Common songbird', lead: 'a songbird' },
    { title: 'Rare songbird', lead: 'a songbird' },
    { title: 'Middling songbird', lead: 'a songbird' },
  ];
  const views = { 'Common songbird': 90000, 'Rare songbird': 40, 'Middling songbird': 5000 };
  assert.deepEqual(rankCandidates('Name a songbird', pages, views), [
    'Rare songbird',
    'Middling songbird',
    'Common songbird',
  ]);
});

test('rankCandidates drops candidates below the relevance floor', () => {
  const pages = [
    { title: 'Songbird', lead: 'a songbird' },
    { title: '2021 songbird illness', lead: 'news' },
  ];
  const views = { Songbird: 900, '2021 songbird illness': 1 };
  assert.deepEqual(rankCandidates('Name a songbird', pages, views), ['Songbird']);
});

test('candidates with unknown views go after known ones, not first', () => {
  const pages = [
    { title: 'Unknown songbird', lead: 'a songbird' },
    { title: 'Known songbird', lead: 'a songbird' },
  ];
  const views = { 'Known songbird': 300 };
  assert.deepEqual(rankCandidates('Name a songbird', pages, views), ['Known songbird', 'Unknown songbird']);
});

test('trusted pages skip the lead check and are ranked by closeness to the calibrated band', () => {
  const pages = [
    { title: 'Large cuckoo', lead: 'a bird of the cuckoo family', trusted: true },
    { title: 'Small songbird', lead: '', trusted: true },
  ];
  const editions = { 'Large cuckoo': 60, 'Small songbird': 4 };
  assert.deepEqual(rankCandidates('Name a country ending in -ia', pages, editions), [
    'Large cuckoo',
    'Small songbird',
  ]);
});
