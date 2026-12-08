const input = document.getElementById('key');
const status = document.getElementById('status');
const spend = document.getElementById('spend');

function describe(key) {
  return key ? `Key saved, ending …${key.slice(-4)}.` : 'No key saved. Using Wikipedia-only candidates.';
}

async function refresh() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  status.textContent = describe(typeof apiKey === 'string' ? apiKey.trim() : '');
}

async function refreshSpend() {
  const { spentUsd } = await chrome.storage.local.get('spentUsd');
  const spent = typeof spentUsd === 'number' ? spentUsd : 0;
  const limit = KrillionLLM.DEFAULT_LIMIT_USD.toFixed(2);
  spend.textContent = `Model spend so far: $${spent.toFixed(4)} of $${limit} per game. Price is unverified.`;
}

document.getElementById('save').addEventListener('click', async () => {
  const value = input.value.trim();
  if (!value) {
    status.textContent = 'Paste a key first.';
    return;
  }
  await chrome.storage.local.set({ apiKey: value });
  input.value = '';
  await refresh();
});

document.getElementById('clear').addEventListener('click', async () => {
  await chrome.storage.local.remove('apiKey');
  input.value = '';
  await refresh();
});

document.getElementById('reset').addEventListener('click', async () => {
  await chrome.storage.local.set({ spentUsd: 0 });
  await refreshSpend();
});

refresh();
refreshSpend();
