// Page driver. Reads the prompt, asks the background for ordered candidates, and
// types them into the game until one is accepted. Each site is an adapter:
// how to read the prompt, type, submit, read the outcome, and whether the game
// allows one answer per prompt. Sites without an adapter use the generic one.

const POLL_MS = 100;
const ANSWER_WAIT_MS = 1500;
const MAX_TRIES = 25;

const text = (el) => (el?.textContent || '').trim();
const bodyText = () => document.body.innerText;

const visible = (el) => !!el && el.offsetParent !== null;

function setInput(el, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buttonByText(pattern) {
  return [...document.querySelectorAll('button')].find((b) => visible(b) && pattern.test(b.innerText.trim()));
}

function leafWithPromptText() {
  return [...document.querySelectorAll('body *')].find((e) => e.childElementCount === 0 && /^Name /.test(text(e)));
}

// The local game reveals an accepted answer as "ANSWER" and waits for DESCEND; a
// rejection shows the answer with "try again".
const localGame = {
  singleAnswer: false,
  prompt: () => document.querySelector('#prompt-text'),
  input: () => document.querySelector('#answer'),
  submit: () => document.querySelector('#submit-btn'),
  promptNumber: () => text(document.querySelector('#prompt-number')),
  outcome(answer) {
    const q = String.fromCharCode(0x201c);
    const qe = String.fromCharCode(0x201d);
    const revealed = `${q}${answer.toUpperCase()}${qe}`;
    const quoted = `${q}${answer}${qe}`;
    const body = bodyText();
    if (body.includes(revealed)) return 'accepted';
    if (body.includes('try again') && body.includes(quoted)) return 'rejected';
    return 'pending';
  },
};

// krillion.io shows the same feedback as the local game ("no echo. try again" for a
// wrong answer, the answer revealed in quotes when accepted), with its own
// selectors. Multiple answers per prompt are allowed.
const krillionIo = {
  singleAnswer: false,
  prompt: () => document.querySelector('.prompt'),
  input: () => document.querySelector('input[placeholder="type one answer\u2026"]'),
  submit: () => buttonByText(/^DIVE$/),
  promptNumber: () => (bodyText().match(/PROMPT \d+ OF \d+/) || [''])[0],
  outcome: localGame.outcome,
};

// Unlimited Krillion allows one answer per prompt. A wrong answer ends the prompt
// with "NO MATCH, +0 pts". "We couldn't check" is a retry, not a rejection. A
// correct answer shows a positive "+N pts".
const unlimitedKrillion = {
  singleAnswer: true,
  waitMs: 20000,
  prompt: leafWithPromptText,
  input: () => document.querySelector('#answer-input'),
  submit: () => buttonByText(/^Dive$/),
  promptNumber: () => (bodyText().match(/Prompt \d+ of \d+/) || [''])[0],
  outcome(answer, baseline) {
    const fresh = (re) => re.test(bodyText()) && !re.test(baseline);
    if (fresh(/\+[1-9]\d* pts/i)) return 'accepted';
    if (fresh(/NO MATCH|Not on our list/i)) return 'rejected';
    if (fresh(/couldn.t check/i)) return 'retry';
    return 'pending';
  },
};

// Fallback for sites without an adapter: the prompt starts with "Name", the input
// is the first visible text field, and the submit button has a common label.
const generic = {
  singleAnswer: true,
  prompt: leafWithPromptText,
  input: () => [...document.querySelectorAll('input[type=text],input:not([type])')].find(visible),
  submit: () => buttonByText(/^(submit|send|answer|dive|go|ok)$/i),
  promptNumber: () => '',
  outcome: unlimitedKrillion.outcome,
};

const ADAPTERS = {
  'localhost:3051': localGame,
  'unlimitedkrillion.com': unlimitedKrillion,
  'krillion.io': krillionIo,
};

const adapter = ADAPTERS[location.host] || generic;

async function outcome(answer, before, baseline) {
  const deadline = Date.now() + (adapter.waitMs || ANSWER_WAIT_MS);
  while (Date.now() < deadline) {
    const result = adapter.outcome(answer, baseline);
    if (result !== 'pending') return result;
    if (adapter.promptNumber() !== before) return 'accepted';
    await wait(POLL_MS);
  }
  return 'timeout';
}

const NEXT_PROMPT = /^(next prompt(\s+enter)?|descend)$/i;
const RESULTS = /^see results$/i;
const FINISHED_GRACE_MS = 1500;
const FINISHED = 'dive finished';

let acceptedPrompt = '';
let acceptedNumber = '';

function nextPromptButton() {
  return buttonByText(NEXT_PROMPT);
}

// Ready means the prompt and the answer box are both on screen. After an accepted
// answer the answer box stays hidden until the game's own Next prompt button is
// pressed. With no answer box and no Next prompt button, or a See results button, the dive is over.
async function waitForReadyPrompt(timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let idleSince = 0;
  let stale = '';
  while (Date.now() < deadline) {
    const next = nextPromptButton();
    if (next) {
      idleSince = 0;
      next.click();
      await wait(POLL_MS * 5);
      continue;
    }
    const promptText = text(adapter.prompt());
    if (promptText && visible(adapter.input()) && adapter.submit()) {
      if (promptText !== acceptedPrompt || adapter.promptNumber() !== acceptedNumber) return promptText;
      stale = promptText;
    }
    if (buttonByText(RESULTS)) return FINISHED;
    if (!visible(adapter.input())) {
      idleSince = idleSince || Date.now();
      if (Date.now() - idleSince >= FINISHED_GRACE_MS) return FINISHED;
    } else {
      idleSince = 0;
    }
    await wait(POLL_MS);
  }
  return stale;
}

async function solveCurrentPrompt(log) {
  const prompt = await waitForReadyPrompt();
  if (prompt === FINISHED) return log('dive finished');
  if (!prompt) return log('no ready prompt on screen');
  if (prompt === acceptedPrompt && adapter.promptNumber() === acceptedNumber) return log('already solved; press Next prompt');
  const reply = await chrome.runtime.sendMessage({ type: 'candidates', prompt });
  if (!reply) return log('no reply from the solver; reload the extension');
  if (reply.error) log(`solver error: ${reply.error}`);
  if (!Array.isArray(reply.candidates)) return log('solver returned no candidates');
  log(`"${prompt}": ${reply.candidates.length} candidates`);
  let input = adapter.input();
  let submit = adapter.submit();
  if (!input || !submit) {
    if ((await waitForReadyPrompt()) === FINISHED) return log('dive finished');
    input = adapter.input();
    submit = adapter.submit();
  }
  if (!input || !submit) return log('no answer box or submit button found');
  const limit = adapter.singleAnswer ? 1 : MAX_TRIES;
  for (const [i, answer] of reply.candidates.slice(0, limit).entries()) {
    const before = adapter.promptNumber();
    const baseline = bodyText();
    setInput(input, answer);
    submit.click();
    let result = await outcome(answer, before, baseline);
    if (result === 'retry') {
      const retryBaseline = bodyText();
      submit.click();
      result = await outcome(answer, before, retryBaseline);
    }
    log(`  ${i + 1}. ${answer}: ${result}`);
    if (result === 'accepted') {
      acceptedPrompt = prompt;
      acceptedNumber = adapter.promptNumber();
      return answer;
    }
    if (adapter.singleAnswer) return null;
    if (result === 'timeout' && adapter.promptNumber() !== before) {
      acceptedPrompt = prompt;
      acceptedNumber = adapter.promptNumber();
      return answer;
    }
  }
  return null;
}

function panel() {
  const box = document.createElement('div');
  box.id = 'krillionite-panel';
  box.popover = 'manual';
  box.style.cssText = 'position:fixed;inset:auto 12px 12px auto;margin:0;z-index:2147483647;display:flex;flex-direction:column;box-sizing:border-box;max-height:calc(100vh - 24px);background:#0b1620;color:#9fe;font:12px monospace;padding:8px;border:1px solid #39f;max-width:320px;';
  const button = document.createElement('button');
  button.textContent = 'Solve prompt';
  button.style.cssText = 'display:block;flex:none;width:100%;min-height:30px;margin-bottom:6px;';
  const out = document.createElement('pre');
  out.style.cssText = 'margin:0;white-space:pre-wrap;flex:1 1 auto;min-height:0;max-height:200px;overflow:auto;';
  box.append(button, out);
  document.body.append(box);
  if (box.showPopover) {
    const promote = () => {
      if (box.matches(':popover-open')) box.hidePopover();
      box.showPopover();
    };
    promote();
    document.addEventListener('toggle', (e) => {
      if (e.target !== box && e.newState === 'open') promote();
    }, true);
    new MutationObserver(promote).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  const log = (line) => { out.textContent += `${line}\n`; };
  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    try {
      const got = await solveCurrentPrompt(log);
      if (got) log(`accepted: ${got}`);
      else if (got === null) log('no accepted answer');
    } catch (err) {
      log(`error: ${err}`);
    } finally {
      button.disabled = false;
    }
  });
}

panel();
