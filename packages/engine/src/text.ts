/**
 * Text utilities for structural grading.
 *
 * Grading tolerates minor misspellings everywhere EXCEPT on the target
 * construct itself (e.g. the required conjunction must be spelled exactly).
 */

/** Lowercase, collapse whitespace, strip punctuation (keeps apostrophes
 * inside words so "don't" survives). */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^\p{L}\p{N}']+/gu, '')
    .replace(/^'+|'+$/g, '');
}

/** Split into normalized word tokens; empty tokens dropped. */
export function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeWord)
    .filter((t) => t.length > 0);
}

/** Classic Levenshtein edit distance. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (prev[j] as number) + 1,
        (curr[j - 1] as number) + 1,
        (prev[j - 1] as number) + cost,
      );
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n] as number;
}

/** Misspelling tolerance: how many edits we forgive for a word of the given
 * length. Short words get 1, longer words 2. Words of 1-3 chars get 0 —
 * too easy to turn into a different word. */
export function allowedEdits(len: number): number {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

/** True when `actual` is `expected` up to a forgivable misspelling. */
export function fuzzyWordEquals(expected: string, actual: string): boolean {
  const e = normalizeWord(expected);
  const a = normalizeWord(actual);
  if (e === a) return true;
  return editDistance(e, a) <= allowedEdits(e.length);
}

/**
 * True when `text` begins with the words of `prefix`, tolerating minor
 * misspellings word-by-word. Used for "kernel preserved" checks.
 */
export function startsWithFuzzy(text: string, prefix: string): boolean {
  const textTokens = tokenize(text);
  const prefixTokens = tokenize(prefix);
  if (textTokens.length < prefixTokens.length) return false;
  return prefixTokens.every((p, i) => fuzzyWordEquals(p, textTokens[i] as string));
}

/** Index (in word tokens of `text`) just past a fuzzy match of `prefix`,
 * or -1 when text doesn't start with prefix. */
export function fuzzyPrefixEnd(text: string, prefix: string): number {
  return startsWithFuzzy(text, prefix) ? tokenize(prefix).length : -1;
}

/** True when the text ends with terminal punctuation (. ! ?), ignoring
 * trailing whitespace and closing quotes. */
export function hasTerminalPunctuation(text: string): boolean {
  return /[.!?]["'”’)]*\s*$/.test(text);
}

/** True when the first letter character of the text is uppercase. */
export function startsCapitalized(text: string): boolean {
  const m = text.match(/\p{L}/u);
  if (!m) return false;
  const ch = m[0];
  return ch === ch.toUpperCase() && ch !== ch.toLowerCase();
}

const VOWELS = /[aeiouy]/;

/**
 * Heuristic keyboard-mash detector for a single normalized token. Lenient by
 * design — misspellings must survive; only strings that don't look like an
 * attempt at an English word should trip it:
 *  - no letters at all ("123", "???")
 *  - 3+ letters with no vowel (a/e/i/o/u/y)
 *  - a run of 6+ consonants ("asdfghjkl")
 *  - the same character 4+ times in a row ("sooooo")
 *  - implausibly long (> 20 chars)
 */
export function looksLikeGibberishWord(token: string): boolean {
  const t = token.toLowerCase();
  if (t.length > 20) return true;
  const letters = t.replace(/[^a-z]/g, '');
  if (letters.length === 0) return true;
  if (letters.length >= 3 && !VOWELS.test(letters)) return true;
  if (/[^aeiouy]{6,}/.test(letters)) return true;
  if (/(.)\1{3,}/.test(t)) return true;
  return false;
}

/** True when a token appears `runLength`+ times in a row ("so so so"). */
export function hasRepeatedTokenRun(tokens: readonly string[], runLength = 3): boolean {
  let run = 1;
  for (let i = 1; i < tokens.length; i++) {
    run = tokens[i] === tokens[i - 1] ? run + 1 : 1;
    if (run >= runLength) return true;
  }
  return false;
}

const ABBREVIATIONS = /\b(Mr|Mrs|Ms|Dr|Prof|St|Mt|Ave|Jr|Sr)\./g;

/** True when the text contains a sentence boundary before its end — i.e. it
 * is two or more sentences, not one. Common title abbreviations (Mr., Dr.)
 * are not counted as boundaries. */
export function hasInternalSentenceBreak(text: string): boolean {
  const cleaned = text.trim().replace(ABBREVIATIONS, '$1');
  return /[.!?]["'”’)]*\s+["'“‘(]*\p{Lu}/u.test(cleaned);
}

/** True when the text reads as shouting: mostly capital letters. Requires a
 * minimum number of letters so short answers and acronyms don't trip it. */
export function isMostlyUppercase(text: string, minLetters = 8): boolean {
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length < minLetters) return false;
  const upper = letters.replace(/[^\p{Lu}]/gu, '');
  return upper.length / letters.length >= 0.6;
}

/** Fraction of `a`'s tokens that also appear in `b` (multiset-insensitive). */
export function tokenOverlap(a: string[], b: string[]): number {
  if (a.length === 0) return 0;
  const bSet = new Set(b);
  const hits = a.filter((t) => bSet.has(t)).length;
  return hits / a.length;
}
