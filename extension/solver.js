// Pure ranking helpers. Loaded by background.js through importScripts and by
// the unit tests through require.

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'to', 'and', 'or', 'for', 'with', 'that', 'is',
  'are', 'name', 'one', 'some', 'whose', 'at', 'least', 'most', 'by', 'on', 'as',
  'it', 'its', 'this', 'same', 'counts', 'once', 'across', 'than', 'more',
]);

const RELEVANCE_FLOOR = 0.5;

function promptTerms(prompt) {
  return prompt
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^\s*(name|list|give|say|tell me)\s+((a|an|one|the|some)\b\s*)?/i, '')
    .replace(/[?.!]+$/, '')
    .trim();
}

function tokens(text) {
  const words = (text.toLowerCase().match(/[a-z0-9]+/g) || []);
  return [...new Set(words)].filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

// Share of the prompt's content words found in the candidate's title and lead.
// A title match alone is not enough: when the lead exists it must also use a
// prompt word, which drops pages that only share a word in their title.
function relevance(prompt, title, lead) {
  const wanted = tokens(prompt);
  if (wanted.length === 0) return 0;
  const leadWords = new Set(tokens(lead));
  if (lead && !wanted.some((w) => leadWords.has(w))) return 0;
  const have = new Set(tokens(`${title} ${lead}`));
  const hits = wanted.filter((w) => have.has(w)).length;
  return hits / wanted.length;
}

// Accepted answers in the labeled dataset have a median of about 35 to 62 language
// editions (Rare to Schooler), with rarer tiers lower. Candidates closest to that band
// on a log scale come first, so the ladder does not start with the least known topics.
const TARGET_EDITIONS = 50;
function bandDistance(editions) {
  return Math.abs(Math.log(editions) - Math.log(TARGET_EDITIONS));
}

// Ordered answer ladder. Known candidates come first, by log distance from TARGET_EDITIONS.
// Unknown candidates follow, by relevance. `pages` are {title, lead, trusted};
// a trusted page came from a list or class and skips the lead check. `editions`
// maps title to a count of language editions.
// Pages without a count go last, because missing data is not evidence of
// obscurity.
function rankCandidates(prompt, pages, editions, floor = RELEVANCE_FLOOR) {
  const relevant = pages
    .map((p) => ({ title: p.title, rel: p.trusted ? 1 : relevance(prompt, p.title, p.lead || '') }))
    .filter((c) => c.rel >= floor);
  const known = relevant.filter((c) => editions[c.title] != null);
  const unknown = relevant.filter((c) => editions[c.title] == null);
  known.sort((a, b) => bandDistance(editions[a.title]) - bandDistance(editions[b.title]) || b.rel - a.rel);
  unknown.sort((a, b) => b.rel - a.rel);
  return [...known, ...unknown].map((c) => c.title);
}

const solverApi = { promptTerms, tokens, relevance, rankCandidates, RELEVANCE_FLOOR };
if (typeof module !== 'undefined') module.exports = solverApi;
if (typeof self !== 'undefined') self.KrillionSolver = solverApi;
