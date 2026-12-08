importScripts('solver.js', 'sources.js', 'constraints.js', 'candidates.js', 'llm.js');

// The key is read per request so that saving it in the options page takes
// effect without reloading the extension.
async function savedKey() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  return typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : null;
}

// Spend lives in storage and is changed only through one queue, so overlapping
// runs add their own cost instead of overwriting each other's totals.
let spendQueue = Promise.resolve();
function serialised(task) {
  const run = spendQueue.then(task);
  spendQueue = run.catch(() => {});
  return run;
}

async function readSpend() {
  const { spentUsd } = await chrome.storage.local.get('spentUsd');
  return typeof spentUsd === 'number' ? spentUsd : 0;
}

async function addSpend(delta) {
  const now = await readSpend();
  await chrome.storage.local.set({ spentUsd: now + delta });
}

async function ladderCandidates(prompt) {
  const key = await savedKey();
  const { KrillionSolver: P, KrillionSources: S, KrillionCandidates: C, KrillionLLM: L } = self;
  if (!key) return C.candidatesFor(prompt, S, P, 25);
  const start = await serialised(readSpend);
  const budget = { limitUsd: L.DEFAULT_LIMIT_USD, spentUsd: start };
  try {
    const models = {
      choose: (p, pool) => L.chooseAnswers(p, pool, key, budget),
      propose: (p) => L.proposeAnswers(p, key, budget),
      verify: (p, list) => L.verifyAnswers(p, list, key, budget),
    };
    return await C.modelCandidates(prompt, S, P, models, 25);
  } finally {
    const delta = budget.spentUsd - start;
    if (delta > 0) await serialised(() => addSpend(delta));
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.type === 'candidates') {
    ladderCandidates(msg.prompt)
      .then((candidates) => reply({ candidates }))
      .catch((err) => reply({ candidates: [], error: String(err) }));
    return true;
  }
  return false;
});
