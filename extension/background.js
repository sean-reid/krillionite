importScripts('solver.js');

const WIKI = 'https://en.wikipedia.org/w/api.php';
const PAGEVIEWS = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user';
const TIMEOUT_MS = 5000;
const MAX_CANDIDATES = 12;

const cache = new Map();

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function cached(key, load) {
  if (!cache.has(key)) cache.set(key, load().catch(() => null));
  return cache.get(key);
}

function searchTitles(query) {
  return cached(`s:${query}`, async () => {
    const url = `${WIKI}?action=query&list=search&srlimit=30&format=json&origin=*&srsearch=${encodeURIComponent(query)}`;
    const data = await getJson(url);
    return data.query.search.map((h) => h.title);
  }).then((v) => v || []);
}

async function fetchLeads(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 20) {
    const batch = titles.slice(i, i + 20);
    const url = `${WIKI}?action=query&prop=extracts&exintro=1&explaintext=1&exchars=400&redirects=1&format=json&origin=*&titles=${encodeURIComponent(batch.join('|'))}`;
    const data = await cached(`x:${batch.join('|')}`, () => getJson(url)).catch(() => null);
    if (!data || !data.query) continue;
    for (const page of Object.values(data.query.pages)) out[page.title] = page.extract || '';
  }
  return out;
}

// Average monthly views over the last 12 full months. Null when unknown.
function fetchViews(title) {
  return cached(`v:${title}`, async () => {
    const end = new Date();
    end.setUTCDate(1);
    const start = new Date(end);
    start.setUTCMonth(start.getUTCMonth() - 12);
    const fmt = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}0100`;
    const url = `${PAGEVIEWS}/${encodeURIComponent(title.replace(/ /g, '_'))}/monthly/${fmt(start)}/${fmt(end)}`;
    const data = await getJson(url);
    const items = data.items || [];
    if (items.length === 0) return null;
    return items.reduce((s, i) => s + i.views, 0) / items.length;
  }).then((v) => v);
}

async function candidatesFor(prompt) {
  const terms = self.KrillionSolver.promptTerms(prompt);
  const titles = [...new Set([...(await searchTitles(terms)), ...(await searchTitles(prompt))])];
  if (titles.length === 0) return [];
  const leads = await fetchLeads(titles);
  const pages = titles.map((title) => ({ title, lead: leads[title] || '' }));
  const relevant = pages.filter((p) => self.KrillionSolver.relevance(prompt, p.title, p.lead) >= self.KrillionSolver.RELEVANCE_FLOOR);
  const views = {};
  for (let i = 0; i < relevant.length; i += 6) {
    const chunk = relevant.slice(i, i + 6);
    const got = await Promise.all(chunk.map((p) => fetchViews(p.title)));
    chunk.forEach((p, j) => { views[p.title] = got[j] || 0; });
  }
  return self.KrillionSolver.rankCandidates(prompt, pages, views).slice(0, MAX_CANDIDATES);
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'candidates') {
    candidatesFor(msg.prompt)
      .then((candidates) => reply({ candidates }))
      .catch((err) => reply({ candidates: [], error: String(err) }));
    return true;
  }
  return false;
});
