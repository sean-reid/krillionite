// Candidate pipeline shared by the extension and the dataset evaluation.
// Members of a matching list article or Wikidata class are trusted; search
// results must also pass the relevance check. All are ranked by sitelink
// count, fewest first.

const QUALIFIER = /\s+(in|that|which|who|whose|with|of|ending|used|from|at|for|on|by|to)\b.*$/i;
const MAX_POOL = 120;

// Head phrases to look up as a list or class, most specific first.
function headTerms(terms) {
  const head = terms.replace(QUALIFIER, '').trim();
  const words = head.split(/\s+/).filter(Boolean);
  const out = [head];
  if (words.length > 1) out.push(words[words.length - 1]);
  return [...new Set(out.filter(Boolean))].slice(0, 2);
}

function constraintsModule() {
  return typeof require !== 'undefined' ? require('./constraints.js') : self.KrillionConstraints;
}

function keepRuleAnswers(prompt, titles) {
  const constraints = constraintsModule();
  return titles.filter((t) => constraints.satisfies(prompt, t));
}

async function candidatesFor(prompt, S, P, limit = 12) {
  const terms = P.promptTerms(prompt);

  const trusted = [];
  for (const head of headTerms(terms)) {
    const [lists, classes] = await Promise.all([S.listArticleMembers(head), S.wikidataClassMembers(head)]);
    trusted.push(...lists, ...classes);
  }

  const searched = [...new Set([...(await S.wikiSearch(terms)), ...(await S.wikiSearch(prompt))])];

  const trustedUnique = [...new Set(trusted)].slice(0, MAX_POOL);
  const searchedUnique = searched.slice(0, MAX_POOL);
  const all = [...new Set([...trustedUnique, ...searchedUnique])];
  if (all.length === 0) return [];

  const leads = await S.leads(searchedUnique);
  const trustedSet = new Set(trustedUnique);
  const pages = all.map((title) => ({
    title,
    lead: leads[title] || '',
    trusted: trustedSet.has(title),
  }));
  const editions = await S.sitelinkCounts(all);
  return keepRuleAnswers(prompt, P.rankCandidates(prompt, pages, editions)).slice(0, limit);
}

function isArticle(title) {
  return !/^(List of |Outline of )|^(Category|Template|Portal|Wikipedia):|:/.test(title);
}

async function classTopUp(prompt, S, P) {
  const members = [];
  const heads = headTerms(P.promptTerms(prompt));
  for (const head of heads) {
    const [lists, classes] = await Promise.all([S.listArticleMembers(head), S.wikidataClassMembers(head)]);
    members.push(...lists, ...classes);
  }
  return keepRuleAnswers(prompt, [...new Set(members)].filter(isArticle)).slice(0, 400);
}

// Model-first: the model proposes answers, and only proposals that resolve to
// an English Wikipedia article survive. Those are ranked by sitelink count.
// Model-first: the sources build a pool of rule-passing Wikipedia articles, the
// pool is filtered by notability, and the model chooses from what is left. The
// model cannot add titles, so an answer always comes from the pool.
const MIN_EDITIONS = 5;
const POOL_FOR_MODEL = 80;

const MIN_POOL_FOR_CHOICE = 10;

// Pool first: rule-passing, notable Wikipedia articles from the sources, and the
// model chooses among them, so it cannot add titles. When the sources have too
// few, the model proposes answers instead, and Wikipedia confirms each one.
async function modelCandidates(prompt, S, P, models, limit = 12) {
  const pool = await classTopUp(prompt, S, P);
  const editions = await S.sitelinkCounts(pool);
  const notable = pool
    .filter((t) => editions[t] != null && editions[t] >= MIN_EDITIONS)
    .sort((a, b) => editions[b] - editions[a])
    .slice(0, POOL_FOR_MODEL);
  let chosen;
  if (notable.length >= MIN_POOL_FOR_CHOICE) {
    chosen = keepRuleAnswers(prompt, await models.choose(prompt, notable)).filter((t) => notable.includes(t));
  } else {
    const proposals = keepRuleAnswers(prompt, [...new Set(await models.propose(prompt))]);
    const confirmed = await S.sitelinkCounts(proposals);
    chosen = proposals.filter((t) => confirmed[t] != null);
    for (const t of chosen) editions[t] = confirmed[t];
  }
  const pages = chosen.map((title) => ({ title, trusted: true }));
  return P.rankCandidates(prompt, pages, editions).slice(0, limit);
}

const candidatesApi = { candidatesFor, modelCandidates, headTerms };
if (typeof module !== 'undefined') module.exports = candidatesApi;
if (typeof self !== 'undefined') self.KrillionCandidates = candidatesApi;
