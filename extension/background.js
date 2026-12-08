importScripts('solver.js', 'sources.js', 'candidates.js', 'llm.js');

// The key is read per request so that saving it in the options page takes
// effect without reloading the extension.
async function savedKey() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  return typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : null;
}

// Model spend persists across runs until the options page resets it.
async function loadBudget() {
  const { KrillionLLM: L } = self;
  const { spentUsd } = await chrome.storage.local.get('spentUsd');
  return { limitUsd: L.DEFAULT_LIMIT_USD, spentUsd: typeof spentUsd === 'number' ? spentUsd : 0 };
}

async function ladderCandidates(prompt) {
  const key = await savedKey();
  const { KrillionSolver: P, KrillionSources: S, KrillionCandidates: C, KrillionLLM: L } = self;
  if (key) {
    const budget = await loadBudget();
    const candidates = await C.modelCandidates(prompt, S, P, (p) => L.proposeAnswers(p, key, budget), 12);
    await chrome.storage.local.set({ spentUsd: budget.spentUsd });
    return candidates;
  }
  return C.candidatesFor(prompt, S, P, 12);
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
