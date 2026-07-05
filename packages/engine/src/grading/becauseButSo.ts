/**
 * Graders for the because/but/so exercise type.
 *
 * The kid sees a sentence kernel ("stem") and a target conjunction, and types
 * the full sentence: stem + conjunction + their own completion.
 *
 *   stem: "The picnic was moved inside"   conjunction: because
 *   good: "The picnic was moved inside because dark clouds were rolling in."
 *
 * Structural checks (all deterministic — this grader drives mastery):
 *   kernel-preserved      answer starts with the stem (misspelling-tolerant)
 *   target-conjunction    the exact conjunction follows the stem (NO
 *                         misspelling tolerance — it's the target construct)
 *   completion-present    at least `minCompletionWords` words after it
 *   completion-new-idea   the completion isn't just the stem restated
 *   capitalized           the sentence starts with a capital letter
 *   terminal-punctuation  the sentence ends with . ! ?
 *
 * Comma placement before but/so is a WARNING (advisory check), not a failure:
 * at this stage of instruction both comma'd and comma-less forms are accepted.
 *
 * What the structural grader cannot judge is semantic sense (does the
 * completion really give a reason after "because"?). That is left to the
 * advisory layer: self-check against the exemplar, the adult review queue
 * (which can retroactively override), and opt-in LLM feedback.
 */

import type {
  BecauseButSoFadedData,
  BecauseButSoIndependentData,
  CheckResult,
  ExerciseItem,
  Verdict,
} from '../types.js';
import {
  fuzzyPrefixEnd,
  hasTerminalPunctuation,
  normalizeWord,
  startsCapitalized,
  tokenize,
  tokenOverlap,
} from '../text.js';
import type { Grader } from './chain.js';

export const MIN_COMPLETION_WORDS = 2;

interface FreeResponseAnswer {
  text: string;
}

function asText(answer: unknown): string | null {
  if (typeof answer === 'string') return answer;
  if (
    answer &&
    typeof answer === 'object' &&
    typeof (answer as FreeResponseAnswer).text === 'string'
  ) {
    return (answer as FreeResponseAnswer).text;
  }
  return null;
}

export function gradeBecauseButSoSentence(
  stem: string,
  conjunction: string,
  rawAnswer: string,
): { verdict: Verdict; checks: CheckResult[] } {
  const checks: CheckResult[] = [];
  const text = rawAnswer.trim();
  const tokens = tokenize(text);

  if (tokens.length === 0) {
    return {
      verdict: 'incorrect',
      checks: [{ id: 'not-empty', passed: false, message: 'Type your whole sentence first.' }],
    };
  }
  checks.push({ id: 'not-empty', passed: true });

  // 1. Kernel preserved (misspelling-tolerant).
  const kernelEnd = fuzzyPrefixEnd(text, stem);
  const kernelOk = kernelEnd >= 0;
  checks.push({
    id: 'kernel-preserved',
    passed: kernelOk,
    ...(kernelOk
      ? {}
      : { message: `Start with the sentence you were given: “${stem}”. Keep it just as it is.` }),
  });

  // 2. Target conjunction, exactly spelled, right after the kernel.
  let conjunctionOk = false;
  if (kernelOk) {
    const nextWord = tokens[kernelEnd];
    conjunctionOk = nextWord !== undefined && normalizeWord(nextWord) === conjunction;
  }
  checks.push({
    id: 'target-conjunction',
    passed: conjunctionOk,
    ...(conjunctionOk
      ? {}
      : {
          message: `Right after “${stem.replace(/[.!?]\s*$/, '')}”, use the word “${conjunction}” — spelled exactly.`,
        }),
  });

  // 3. Completion length.
  const completionTokens = kernelOk && conjunctionOk ? tokens.slice(kernelEnd + 1) : [];
  const completionOk = completionTokens.length >= MIN_COMPLETION_WORDS;
  if (kernelOk && conjunctionOk) {
    checks.push({
      id: 'completion-present',
      passed: completionOk,
      ...(completionOk
        ? {}
        : { message: `After “${conjunction}”, add your own idea — a few words, not just one.` }),
    });
  }

  // 4. The completion should be a new idea, not the stem again.
  if (completionOk) {
    const stemTokens = tokenize(stem);
    const overlap = tokenOverlap(completionTokens, stemTokens);
    const newIdea = overlap < 0.8;
    checks.push({
      id: 'completion-new-idea',
      passed: newIdea,
      ...(newIdea
        ? {}
        : { message: `After “${conjunction}”, say something new — don't repeat the first part.` }),
    });
  }

  // 5. Mechanics.
  const capOk = startsCapitalized(text);
  checks.push({
    id: 'capitalized',
    passed: capOk,
    ...(capOk ? {} : { message: 'Sentences start with a capital letter.' }),
  });
  const punctOk = hasTerminalPunctuation(text);
  checks.push({
    id: 'terminal-punctuation',
    passed: punctOk,
    ...(punctOk ? {} : { message: 'End your sentence with a period, question mark, or exclamation point.' }),
  });

  const required = checks.filter((c) => c.id !== 'comma-hint');
  const verdict: Verdict = required.every((c) => c.passed) ? 'correct' : 'incorrect';

  // Advisory comma hint for but/so joining two full clauses (never fails).
  if (verdict === 'correct' && (conjunction === 'but' || conjunction === 'so')) {
    const stemText = stem.replace(/[.!?]\s*$/, '');
    const hasComma = new RegExp(`,\\s*${conjunction}\\b`, 'i').test(text);
    if (!hasComma && new RegExp(`\\b${conjunction}\\b`, 'i').test(text)) {
      checks.push({
        id: 'comma-hint',
        passed: true,
        message: `Nice sentence! Writers often put a comma before “${conjunction}” when it joins two complete thoughts: “${stemText}, ${conjunction} …”.`,
      });
    }
  }

  return { verdict, checks };
}

/** Structural grader for faded + independent because/but/so items. */
export const becauseButSoStructuralGrader: Grader = {
  id: 'because-but-so-structural',
  canDriveMastery: true,
  grade(item: ExerciseItem, answer: unknown) {
    const data = item.data;
    if (data.kind !== 'because-but-so' || (data.phase !== 'faded' && data.phase !== 'independent')) {
      return { verdict: 'unknown', checks: [] };
    }
    const text = asText(answer);
    if (text === null) return { verdict: 'unknown', checks: [] };
    const d = data as BecauseButSoFadedData | BecauseButSoIndependentData;
    return gradeBecauseButSoSentence(d.stem, d.conjunction, text);
  },
};
