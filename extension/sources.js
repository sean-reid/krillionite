// Network sources: Wikipedia search and list articles, Wikidata class
// membership, leads and pageviews. Uses the global fetch, so the same code
// runs in the extension service worker and under Node for evaluation.

const WIKI = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const TIMEOUT_MS = 6000;
const SPARQL_TIMEOUT_MS = 30000;

const sourceMemo = new Map();
const MAX_IN_FLIGHT = 4;
const API_UA = 'krillionite-extension/0.1 (personal research)';
let inFlight = 0;
const waiting = [];

function slot() {
  if (inFlight < MAX_IN_FLIGHT) { inFlight++; return Promise.resolve(); }
  return new Promise((resolve) => waiting.push(resolve));
}

function release() {
  const next = waiting.shift();
  if (next) next(); else inFlight--;
}

// Capped concurrency, and one retry after a 429 that honours Retry-After.
async function getJson(url, init = {}, timeoutMs = TIMEOUT_MS) {
  await slot();
  try {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        ...init,
        headers: { 'Api-User-Agent': API_UA, ...(init.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 && attempt < 1) {
        const wait = Number(res.headers.get('Retry-After')) || 2;
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    }
  } finally {
    release();
  }
}

// Memoises per key; a failed load is cached as null so one outage doesn't
// stall every prompt that hits it.
function memoised(key, load) {
  if (!sourceMemo.has(key)) sourceMemo.set(key, load().catch(() => null));
  return sourceMemo.get(key);
}

const enc = encodeURIComponent;

function wikiSearch(query, limit = 30) {
  return memoised(`s:${query}`, async () => {
    const d = await getJson(`${WIKI}?action=query&list=search&srlimit=${limit}&format=json&origin=*&srsearch=${enc(query)}`);
    return d.query.search.map((h) => h.title);
  }).then((v) => v || []);
}

// Entries of the English "List of <term>" article, read from its wikitext
// bullets: "* [[Target|label]]". Returns [] when no such list exists.
function listArticleMembers(term) {
  return memoised(`l:${term}`, async () => {
    const hits = await wikiSearch(`intitle:"List of" ${term}`, 5);
    const listTitle = hits.find((t) => /^List of/i.test(t));
    if (!listTitle) return [];
    const d = await getJson(`${WIKI}?action=parse&prop=wikitext&format=json&origin=*&redirects=1&page=${enc(listTitle)}`);
    const wikitext = d.parse?.wikitext?.['*'] || '';
    const members = [];
    for (const line of wikitext.split('\n')) {
      if (!/^\*/.test(line)) continue;
      const link = line.match(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/);
      if (!link || /^(File|Category|Image|Wikipedia):/i.test(link[1])) continue;
      members.push(link[1].trim());
    }
    return members;
  }).then((v) => v || []);
}

// Wikidata entity id for a common noun, or null.
function wikidataClassId(term) {
  return memoised(`q:${term}`, async () => {
    const d = await getJson(`${WIKIDATA_API}?action=wbsearchentities&format=json&origin=*&language=en&type=item&limit=10&search=${enc(term)}`);
    const hits = d.search || [];
    const exact = hits.find((h) => (h.label || '').toLowerCase() === term.toLowerCase());
    return (exact || hits[0] || {}).id || null;
  });
}

// English Wikipedia titles of Wikidata items that are instances of the class
// (or of a subclass of it).
function wikidataClassMembers(term) {
  return memoised(`w:${term}`, async () => {
    const qid = await wikidataClassId(term);
    if (!qid) return [];
    const query = `SELECT ?article WHERE {
      ?item wdt:P31/wdt:P279* wd:${qid} .
      FILTER NOT EXISTS { ?item wdt:P576 ?end }
      ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
    } LIMIT 5000`;
    const d = await getJson(`${WIKIDATA_SPARQL}?format=json&query=${enc(query)}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'krillionite-extension/0.1' },
    }, SPARQL_TIMEOUT_MS);
    return d.results.bindings.map((b) => decodeURIComponent(b.article.value.split('/wiki/')[1]).replace(/_/g, ' '));
  }).then((v) => v || []);
}

function leads(titles) {
  return memoised(`x:${titles.join('|')}`, async () => {
    const out = {};
    for (let i = 0; i < titles.length; i += 20) {
      const batch = titles.slice(i, i + 20);
      const d = await getJson(`${WIKI}?action=query&prop=extracts&exintro=1&explaintext=1&exchars=400&redirects=1&format=json&origin=*&titles=${enc(batch.join('|'))}`);
      for (const page of Object.values(d.query?.pages || {})) out[page.title] = page.extract || '';
    }
    return out;
  }).then((v) => v || {});
}

// Number of language editions of each English article title. Fewer editions
// means a more obscure topic. Batched 50 titles per request. Unknown titles
// map to null.
function sitelinkCounts(titles) {
  return memoised(`sl:${titles.join('|')}`, async () => {
    const out = {};
    for (let i = 0; i < titles.length; i += 50) {
      const batch = titles.slice(i, i + 50);
      const d = await getJson(`${WIKIDATA_API}?action=wbgetentities&format=json&origin=*&sites=enwiki&props=sitelinks&titles=${enc(batch.join('|'))}`);
      for (const entity of Object.values(d.entities || {})) {
        const title = entity.sitelinks?.enwiki?.title;
        if (title) out[title] = Object.keys(entity.sitelinks).length;
      }
    }
    return out;
  }).then((v) => v || {});
}

const sourcesApi = { wikiSearch, listArticleMembers, wikidataClassMembers, leads, sitelinkCounts };
if (typeof module !== 'undefined') module.exports = sourcesApi;
if (typeof self !== 'undefined') self.KrillionSources = sourcesApi;
