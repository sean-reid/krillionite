// Page driver. Reads the prompt, asks the background for an ordered answer
// ladder, and submits down it until the game accepts one.

const ADAPTERS = {
  'localhost:3051': {
    prompt: '#prompt-text',
    number: '#prompt-number',
    input: '#answer',
    submit: '#submit-btn',
  },
};

const adapter = ADAPTERS[location.host];
const POLL_MS = 100;
const ANSWER_WAIT_MS = 1500;
const MAX_TRIES = 25;

const text = (sel) => (document.querySelector(sel)?.textContent || '').trim();

function setInput(el, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// The game reveals an accepted answer as "ANSWER" with its tier and waits for
// DESCEND, so the reveal is the acceptance signal. A rejection shows the answer
// with "try again". Resolves 'accepted', 'rejected', or 'timeout'.
async function outcome(answer) {
  const revealed = `\u201c${answer.toUpperCase()}\u201d`;
  const quoted = `\u201c${answer}\u201d`;
  const deadline = Date.now() + ANSWER_WAIT_MS;
  while (Date.now() < deadline) {
    const body = document.body.innerText;
    if (body.includes(revealed)) return 'accepted';
    if (body.includes('try again') && body.includes(quoted)) return 'rejected';
    await wait(POLL_MS);
  }
  return 'timeout';
}

async function solveCurrentPrompt(log) {
  const prompt = text(adapter.prompt);
  if (!prompt) return log('no prompt on screen');
  const reply = await chrome.runtime.sendMessage({ type: 'candidates', prompt });
  if (reply.error) log(`solver error: ${reply.error}`);
  log(`"${prompt}": ${reply.candidates.length} candidates`);
  const input = document.querySelector(adapter.input);
  const submit = document.querySelector(adapter.submit);
  for (const [i, answer] of reply.candidates.slice(0, MAX_TRIES).entries()) {
    const before = text(adapter.number);
    setInput(input, answer);
    submit.click();
    const result = await outcome(answer);
    log(`  ${i + 1}. ${answer}: ${result}`);
    if (result === 'accepted') return answer;
    if (text(adapter.number) !== before) return answer;
  }
  return null;
}

function panel() {
  const box = document.createElement('div');
  box.id = 'krillionite-panel';
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:99999;background:#0b1620;color:#9fe;font:12px monospace;padding:8px;border:1px solid #39f;max-width:320px;';
  const button = document.createElement('button');
  button.textContent = 'Solve prompt';
  button.style.cssText = 'display:block;width:100%;margin-bottom:6px;';
  const out = document.createElement('pre');
  out.style.cssText = 'margin:0;white-space:pre-wrap;max-height:200px;overflow:auto;';
  box.append(button, out);
  document.body.append(box);
  const log = (line) => { out.textContent += `${line}\n`; };
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const got = await solveCurrentPrompt(log);
      log(got ? `accepted: ${got}` : 'no accepted answer');
    } catch (err) {
      log(`error: ${err}`);
    } finally {
      button.disabled = false;
    }
  });
}

if (adapter) panel();
