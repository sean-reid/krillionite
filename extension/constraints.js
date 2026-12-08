// Checks the letter and length rules that prompts state, so a model answer that
// breaks a rule is dropped before it reaches the game. Prompts with no rule this
// file recognises pass unchanged.

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function lettersOnly(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
}

function satisfies(rawPrompt, answer) {
  const prompt = rawPrompt.replace(/[\u2018\u2019]/g, "'");
  const letters = lettersOnly(answer);
  if (letters.length === 0) return false;

  const endsIn = prompt.match(/ends? (?:in|with) (?:the )?letter ([a-z])\b/i);
  if (endsIn && !letters.endsWith(endsIn[1].toLowerCase())) return false;

  const startsWith = prompt.match(/starts? (?:in|with) (?:the )?letter ([a-z])\b/i);
  if (startsWith && !letters.startsWith(startsWith[1].toLowerCase())) return false;

  const notContains = prompt.match(/(?:does not|doesn't|cannot|can't) contain (?:the )?letter ([a-z])\b/i);
  if (notContains && letters.includes(notContains[1].toLowerCase())) return false;

  const contains = prompt.match(/(?<!not |n't )contains? (?:the )?letter ([a-z])\b/i);
  if (contains && !letters.includes(contains[1].toLowerCase())) return false;

  const count = prompt.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten) ([A-Z])s\b/);
  if (count) {
    const wanted = /^\d+$/.test(count[1]) ? Number(count[1]) : NUMBER_WORDS[count[1].toLowerCase()];
    const letter = count[2].toLowerCase();
    if (letters.split(letter).length - 1 !== wanted) return false;
  }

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
