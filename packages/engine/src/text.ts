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

/** Fraction of `a`'s tokens that also appear in `b` (multiset-insensitive). */
export function tokenOverlap(a: string[], b: string[]): number {
  if (a.length === 0) return 0;
  const bSet = new Set(b);
  const hits = a.filter((t) => bSet.has(t)).length;
  return hits / a.length;
}
