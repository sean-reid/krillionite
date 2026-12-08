const test = require('node:test');
const assert = require('node:assert/strict');
const { satisfies } = require('../constraints.js');

test('ends-in-letter rule keeps only answers ending in that letter', () => {
  const q = 'Name a country whose English name ends in the letter E';
  assert.equal(satisfies(q, 'Greece'), true);
  assert.equal(satisfies(q, 'Kiribati'), false);
});

test('starts-with rule checks the first letter', () => {
  assert.equal(satisfies('Name a fruit that starts with the letter B', 'Banana'), true);
  assert.equal(satisfies('Name a fruit that starts with the letter B', 'Apple'), false);
});

test('exact length rule counts letters, as digits or as words', () => {
  assert.equal(satisfies('Name an animal whose name is exactly four letters long', 'Ibex'), true);
  assert.equal(satisfies('Name an animal whose name is exactly four letters long', 'Lion'), true);
  assert.equal(satisfies('Name an animal whose name is exactly 5 letters long', 'Lion'), false);
});

test('prompts with no recognised rule pass any answer', () => {
  assert.equal(satisfies('Name a superhero team', 'Avengers'), true);
});

test('contains rule keeps only answers with that letter', () => {
  const q = 'Name a fruit that contains the letter Q';
  assert.equal(satisfies(q, 'Quince'), true);
  assert.equal(satisfies(q, 'Apple'), false);
});

test('does not contain rule drops answers with that letter', () => {
  const q = "Name a fruit that doesn't contain the letter A";
  assert.equal(satisfies(q, 'Lemon'), true);
  assert.equal(satisfies(q, 'Apple'), false);
});

test('letter count rule counts occurrences of that letter', () => {
  const q = 'Name a fruit with two Es';
  assert.equal(satisfies(q, 'Cherry'), false);
  assert.equal(satisfies(q, 'Mango'), false);
  assert.equal(satisfies(q, 'Blueberry'), true);
  assert.equal(satisfies(q, 'Elderberry'), false);
});

test('letter count rule ignores ordinary words that look like it', () => {
  assert.equal(satisfies('Name one US state', 'Texas'), true);
  assert.equal(satisfies('Name one is a planet', 'Mars'), true);
});

test('curly apostrophes do not disable the does-not-contain rule', () => {
  const q = 'Name a fruit that doesn\u2019t contain the letter A';
  assert.equal(satisfies(q, 'Lemon'), true);
  assert.equal(satisfies(q, 'Apple'), false);
});

test('accented letters count as their base letter', () => {
  assert.equal(satisfies('Name a country whose English name ends in the letter E', 'Caf\u00e9'), true);
  assert.equal(satisfies('Name a country whose English name ends in the letter E', 'Cura\u00e7ao'), false);
});

test('Republic of the Congo fails an ends-in-E prompt', () => {
  const q = 'Name a country whose English name ends in the letter E';
  assert.equal(satisfies(q, 'Republic of the Congo'), false);
  assert.equal(satisfies(q, 'Democratic Republic of the Congo'), false);
});
