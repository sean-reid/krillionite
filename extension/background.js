importScripts('solver.js', 'sources.js', 'candidates.js', 'llm.js');

// The key is read per request so that saving it in the options page takes
// effect without reloading the extension.
async function savedKey() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  return typeof apiKey === 'string' && apiKey.trim() ? apiKey.trim() : null;
}

async function ladderCandidates(prompt) {
  const key = await savedKey();
  const { KrillionSolver: P, KrillionSources: S, KrillionCandidates: C, KrillionLLM: L } = self;
  if (key) {
    return C.modelCandidates(prompt, S, P, (p) => L.proposeAnswers(p, key), 12);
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
