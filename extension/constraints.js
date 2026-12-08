// Checks the letter and length rules that prompts state, so a model answer that
// breaks a rule is dropped before it reaches the game. Prompts with no rule this
// file recognises pass unchanged.

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function lettersOnly(text) {
  return text.toLowerCase().replace(/[^a-z]/g, '');
}

function satisfies(prompt, answer) {
  const letters = lettersOnly(answer);
  if (letters.length === 0) return false;

  const endsIn = prompt.match(/ends? (?:in|with) (?:the )?letter ([a-z])\b/i);
  if (endsIn && !letters.endsWith(endsIn[1].toLowerCase())) return false;

  const startsWith = prompt.match(/starts? (?:in|with) (?:the )?letter ([a-z])\b/i);
  if (startsWith && !letters.startsWith(startsWith[1].toLowerCase())) return false;

  const length = prompt.match(/exactly (\d+|one|two|three|four|five|six|seven|eight|nine|ten) letters?\b/i);
  if (length) {
    const wanted = /^\d+$/.test(length[1]) ? Number(length[1]) : NUMBER_WORDS[length[1].toLowerCase()];
    if (letters.length !== wanted) return false;
  }
  return true;
}

const api = { satisfies };
if (typeof module !== 'undefined') module.exports = api;
if (typeof self !== 'undefined') self.KrillionConstraints = api;
