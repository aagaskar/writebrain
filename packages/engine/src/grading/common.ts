/**
 * Graders shared across exercise types: multiple-choice recognition,
 * worked-example self-explanation, and the advisory graders (self-check
 * rubric, adult review queue marker). Advisory graders always return
 * 'unknown' — they can never drive mastery.
 */

import type { CheckResult, ExerciseItem, SelfExplanationPrompt } from '../types.js';
import type { Grader } from './chain.js';

function recognitionPayload(item: ExerciseItem): { choices: string[]; correctIndex: number } | null {
  const d = item.data;
  if (d.phase === 'recognition' && 'choices' in d && 'correctIndex' in d) {
    return { choices: d.choices, correctIndex: d.correctIndex };
  }
  return null;
}

/** Deterministic grader for any recognition (multiple-choice) item. */
export const recognitionGrader: Grader = {
  id: 'recognition-choice',
  canDriveMastery: true,
  grade(item, answer) {
    const payload = recognitionPayload(item);
    if (!payload || typeof answer !== 'number') return { verdict: 'unknown', checks: [] };
    const passed = answer === payload.correctIndex;
    return {
      verdict: passed ? 'correct' : 'incorrect',
      checks: [
        {
          id: 'choice',
          passed,
          ...(passed ? {} : { message: `The best answer was: “${payload.choices[payload.correctIndex]}”.` }),
        },
      ],
    };
  },
};

/** Answer payload for a worked example: the kid's chosen index per
 * self-explanation prompt, in order. */
export interface WorkedAnswer {
  selfExplanationChoices: number[];
}

function workedPrompts(item: ExerciseItem): SelfExplanationPrompt[] | null {
  const d = item.data;
  if (d.kind === 'because-but-so' && d.phase === 'worked') {
    return d.steps.flatMap((s) => (s.selfExplanation ? [s.selfExplanation] : []));
  }
  return null;
}

/**
 * Deterministic grader for worked-example self-explanation answers.
 * The verdict reflects self-explanation accuracy; the mastery machine treats
 * completing a worked example as a study event regardless of verdict.
 */
export const workedExampleGrader: Grader = {
  id: 'worked-self-explanation',
  canDriveMastery: true,
  grade(item, answer) {
    const prompts = workedPrompts(item);
    const a = answer as WorkedAnswer | null;
    if (!prompts || !a || !Array.isArray(a.selfExplanationChoices)) {
      return { verdict: 'unknown', checks: [] };
    }
    const checks: CheckResult[] = prompts.map((p, i) => {
      const passed = a.selfExplanationChoices[i] === p.correctIndex;
      return {
        id: `self-explanation-${i}`,
        passed,
        message: p.explanation,
      };
    });
    return { verdict: checks.every((c) => c.passed) ? 'correct' : 'incorrect', checks };
  },
};

/** Answer payloads may carry the kid's self-check rubric responses. */
export interface SelfCheckPayload {
  selfCheck?: boolean[];
}

/** Rubric lines for self-checking a because/but/so sentence vs the exemplar. */
export const BECAUSE_BUT_SO_RUBRIC: readonly string[] = [
  'My sentence keeps the words I was given.',
  'The part I added makes sense with the joining word.',
  'My sentence would sound right read out loud.',
];

/**
 * Advisory self-check grader: reflects the kid's own rubric checkboxes back
 * as feedback. Always 'unknown' — self-assessment never drives mastery.
 */
export const selfCheckGrader: Grader = {
  id: 'self-check-rubric',
  canDriveMastery: false,
  grade(item, answer) {
    const payload = answer as SelfCheckPayload | null;
    const boxes = payload && typeof payload === 'object' ? payload.selfCheck : undefined;
    if (!boxes || !Array.isArray(boxes)) return { verdict: 'unknown', checks: [] };
    const checks: CheckResult[] = boxes.map((b, i) => ({
      id: `self-check-${i}`,
      passed: b,
      ...(b ? {} : { message: BECAUSE_BUT_SO_RUBRIC[i] ?? 'Check this one again.' }),
    }));
    return { verdict: 'unknown', checks };
  },
};

/**
 * Advisory marker grader: flags free-response attempts for the adult review
 * queue. The queue never blocks the session; an adult can retroactively
 * override the verdict later (see profile.applyAdultOverride).
 */
export const adultQueueGrader: Grader = {
  id: 'adult-review-queue',
  canDriveMastery: false,
  grade(item) {
    const isFreeResponse = item.phase === 'faded' || item.phase === 'independent';
    return {
      verdict: 'unknown',
      checks: [{ id: 'adult-review-requested', passed: isFreeResponse }],
    };
  },
};
