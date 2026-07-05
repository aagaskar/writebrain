import { describe, expect, it } from 'vitest';
import {
  allowedEdits,
  editDistance,
  fuzzyPrefixEnd,
  fuzzyWordEquals,
  hasInternalSentenceBreak,
  hasRepeatedTokenRun,
  hasTerminalPunctuation,
  isMostlyUppercase,
  looksLikeGibberishWord,
  normalizeWord,
  startsCapitalized,
  startsWithFuzzy,
  tokenize,
  tokenOverlap,
} from '../src/index.js';

describe('normalizeWord / tokenize', () => {
  it('lowercases and strips punctuation but keeps inner apostrophes', () => {
    expect(normalizeWord('Dog,')).toBe('dog');
    expect(normalizeWord("don't")).toBe("don't");
    expect(normalizeWord('"Hello!"')).toBe('hello');
  });

  it('tokenizes on whitespace and drops empties', () => {
    expect(tokenize('  The dog barked.  ')).toEqual(['the', 'dog', 'barked']);
  });
});

describe('editDistance', () => {
  it('computes classic distances', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
  });
});

describe('misspelling tolerance', () => {
  it('gives no slack to very short words', () => {
    expect(allowedEdits(3)).toBe(0);
    expect(fuzzyWordEquals('but', 'bat')).toBe(false);
    expect(fuzzyWordEquals('so', 'os')).toBe(false);
  });

  it('forgives one edit on medium words, two on long ones', () => {
    expect(fuzzyWordEquals('garden', 'gardin')).toBe(true);
    expect(fuzzyWordEquals('thunder', 'thunedr')).toBe(true);
    expect(fuzzyWordEquals('cat', 'dog')).toBe(false);
  });
});

describe('startsWithFuzzy / fuzzyPrefixEnd', () => {
  it('matches exact prefixes', () => {
    expect(startsWithFuzzy('The bus was late because of snow.', 'The bus was late')).toBe(true);
    expect(fuzzyPrefixEnd('The bus was late because of snow.', 'The bus was late')).toBe(4);
  });

  it('tolerates a misspelling inside the kernel', () => {
    expect(startsWithFuzzy('The bus was layte because of snow.', 'The bus was late')).toBe(true);
  });

  it('gives no misspelling slack to very short kernel words', () => {
    expect(startsWithFuzzy('The buss was late because of snow.', 'The bus was late')).toBe(false);
  });

  it('rejects a changed kernel', () => {
    expect(startsWithFuzzy('A train was late because of snow.', 'The bus was late')).toBe(false);
    expect(fuzzyPrefixEnd('A train was late.', 'The bus was late')).toBe(-1);
  });

  it('rejects text shorter than the kernel', () => {
    expect(startsWithFuzzy('The bus', 'The bus was late')).toBe(false);
  });
});

describe('mechanics checks', () => {
  it('detects terminal punctuation, including after closing quotes', () => {
    expect(hasTerminalPunctuation('It rained.')).toBe(true);
    expect(hasTerminalPunctuation('Did it rain?  ')).toBe(true);
    expect(hasTerminalPunctuation('He said "run!"')).toBe(true);
    expect(hasTerminalPunctuation('It rained')).toBe(false);
  });

  it('detects capitalization of the first letter', () => {
    expect(startsCapitalized('The dog')).toBe(true);
    expect(startsCapitalized('  "The dog"')).toBe(true);
    expect(startsCapitalized('the dog')).toBe(false);
    expect(startsCapitalized('123')).toBe(false);
  });
});

describe('gibberish heuristics', () => {
  it('flags keyboard mash, numbers, and letter-stretching', () => {
    for (const junk of ['qwrtpsd', 'asdfghjkl', '123', '!!!', 'sooooo', 'xxxxxxxxxxxxxxxxxxxxxxx']) {
      expect(looksLikeGibberishWord(junk), junk).toBe(true);
    }
  });

  it('accepts real words, typos, and vowel-light words', () => {
    for (const word of ['because', 'wether', 'teribble', 'rhythm', 'dry', 'strengths', "don't"]) {
      expect(looksLikeGibberishWord(word), word).toBe(false);
    }
  });

  it('detects repeated token runs of three or more', () => {
    expect(hasRepeatedTokenRun(['rain', 'rain', 'rain'])).toBe(true);
    expect(hasRepeatedTokenRun(['very', 'very', 'hard'])).toBe(false);
  });

  it('detects internal sentence breaks but forgives title abbreviations', () => {
    expect(hasInternalSentenceBreak('It rained. We left.')).toBe(true);
    expect(hasInternalSentenceBreak('It rained! We left.')).toBe(true);
    expect(hasInternalSentenceBreak('Mr. Ortega found a hole in the net.')).toBe(false);
    expect(hasInternalSentenceBreak('It rained all day.')).toBe(false);
  });

  it('detects shouting only past a minimum length', () => {
    expect(isMostlyUppercase('IT RAINED REALLY HARD')).toBe(true);
    expect(isMostlyUppercase('It rained really hard')).toBe(false);
    expect(isMostlyUppercase('OK')).toBe(false); // too short to judge
  });
});

describe('tokenOverlap', () => {
  it('measures how much of a is contained in b', () => {
    expect(tokenOverlap(['a', 'b'], ['a', 'b', 'c'])).toBe(1);
    expect(tokenOverlap(['a', 'x'], ['a', 'b'])).toBe(0.5);
    expect(tokenOverlap([], ['a'])).toBe(0);
  });
});
