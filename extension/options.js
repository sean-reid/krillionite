const input = document.getElementById('key');
const status = document.getElementById('status');

function describe(key) {
  return key ? `Key saved, ending …${key.slice(-4)}.` : 'No key saved. Using Wikipedia-only candidates.';
}

async function refresh() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  status.textContent = describe(typeof apiKey === 'string' ? apiKey.trim() : '');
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

refresh();
