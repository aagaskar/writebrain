/**
 * Pluggable grader chain.
 *
 * Every exercise type has an ordered list of graders. Each grader inspects
 * the item + answer and returns a GradeResult. The chain runs ALL graders
 * (each contributes feedback), but the mastery verdict is decided by the
 * FIRST mastery-capable grader (deterministic or structural-heuristic) that
 * returns a definite verdict. Advisory graders — self-check rubrics, the
 * adult review queue, opt-in LLM grading — always return 'unknown' and can
 * never move the mastery machine.
 */

import type { ExerciseItem, GradeResult, Verdict } from '../types.js';

export interface Grader {
  id: string;
  /** Only deterministic / structural-heuristic graders may set this. */
  canDriveMastery: boolean;
  grade(item: ExerciseItem, answer: unknown): Omit<GradeResult, 'graderId' | 'canDriveMastery'>;
}

export interface ChainOutcome {
  grades: GradeResult[];
  /** Verdict from the first mastery-capable grader with a definite verdict;
   * 'unknown' if none produced one. */
  masteryVerdict: Verdict;
}

export function runGraderChain(
  graders: readonly Grader[],
  item: ExerciseItem,
  answer: unknown,
): ChainOutcome {
  const grades: GradeResult[] = [];
  let masteryVerdict: Verdict = 'unknown';
  for (const grader of graders) {
    const partial = grader.grade(item, answer);
    const result: GradeResult = {
      graderId: grader.id,
      canDriveMastery: grader.canDriveMastery,
      verdict: partial.verdict,
      checks: partial.checks,
    };
    grades.push(result);
    if (grader.canDriveMastery && masteryVerdict === 'unknown' && result.verdict !== 'unknown') {
      masteryVerdict = result.verdict;
    }
  }
  return { grades, masteryVerdict };
}
