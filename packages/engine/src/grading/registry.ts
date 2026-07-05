/**
 * Grader chain registry: which graders run, in order, for each exercise
 * type and phase. The chain for a given attempt is assembled here so the
 * ordering rule — mastery-capable graders first, advisory graders after —
 * lives in one place.
 */

import type { ExerciseItem, ProfileSettings } from '../types.js';
import type { Grader } from './chain.js';
import { becauseButSoStructuralGrader } from './becauseButSo.js';
import { adultQueueGrader, recognitionGrader, selfCheckGrader, workedExampleGrader } from './common.js';

export function gradersForItem(item: ExerciseItem, settings: ProfileSettings): Grader[] {
  const chain: Grader[] = [];

  if (item.phase === 'recognition') {
    chain.push(recognitionGrader);
    return chain;
  }

  if (item.phase === 'worked') {
    chain.push(workedExampleGrader);
    return chain;
  }

  // Free-response phases: structural grader drives mastery, advisory after.
  switch (item.type) {
    case 'because-but-so':
      chain.push(becauseButSoStructuralGrader);
      break;
    default:
      // Exercise types not yet implemented have no mastery grader; the
      // chain yields 'unknown' and the attempt cannot move mastery.
      break;
  }

  chain.push(selfCheckGrader);
  if (settings.adultReviewEnabled) chain.push(adultQueueGrader);
  // Opt-in LLM grading is asynchronous and app-side; its advisory feedback
  // is attached later via attachAdvisoryFeedback().

  return chain;
}
