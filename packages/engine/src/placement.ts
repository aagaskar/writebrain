/**
 * Adaptive placement test for new profiles.
 *
 * Recognition-style (multiple-choice) items only — no free writing during
 * placement. The test binary-searches the placement ladder (placement-
 * eligible skills in teaching order), starting from a grade-based prior.
 *
 * Conservative by construction:
 *  - A skill is credited only if ALL its probe items are answered correctly.
 *  - If the item budget runs out mid-probe, the open probe counts as a fail
 *    (round down).
 *  - Credited skills are only PROVISIONALLY mastered; immediate short-
 *    interval confirmation reviews (run by the normal scheduler) must
 *    confirm them, and any failed confirmation demotes to full teaching.
 */

import type { PlacementConfig, PlacementState, Profile, SkillId } from './types.js';
import { getSkill, PLACEMENT_LADDER } from './skills.js';
import { DEFAULT_MASTERY_CONFIG, stepSkillState } from './mastery.js';
import type { MasteryConfig } from './types.js';

export const DEFAULT_PLACEMENT_CONFIG: PlacementConfig = {
  itemsPerSkill: 2,
  passThreshold: 2,
  maxTotalItems: 16,
};

/** Grade-based starting index on the ladder (a prior, refined by search). */
export function gradePrior(grade: number, ladderLength: number): number {
  const g = Math.min(Math.max(grade, 3), 8);
  // Grade 3 starts at the bottom; grade 8 starts ~2/3 up the ladder.
  const idx = Math.round(((g - 3) / 5) * (ladderLength - 1) * 0.66);
  return Math.min(Math.max(idx, 0), ladderLength - 1);
}

export function startPlacement(grade: number, ladder: readonly SkillId[] = PLACEMENT_LADDER): PlacementState {
  const first = gradePrior(grade, ladder.length);
  return {
    status: 'in-progress',
    ladder: [...ladder],
    lo: 0,
    hi: ladder.length - 1,
    probing: first,
    probes: [{ skillId: ladder[first] as SkillId, asked: 0, correct: 0, passed: null }],
    totalAsked: 0,
    startAtLadderIndex: null,
  };
}

/** The skill to fetch the next recognition item for, or null when done. */
export function placementNextSkill(state: PlacementState): SkillId | null {
  if (state.status !== 'in-progress' || state.probing === null) return null;
  return state.ladder[state.probing] ?? null;
}

function finish(state: PlacementState): PlacementState {
  return {
    ...state,
    status: 'complete',
    probing: null,
    // lo is the first ladder index NOT confirmed known — start learning there.
    startAtLadderIndex: state.lo,
  };
}

function openProbe(state: PlacementState, idx: number): PlacementState {
  return {
    ...state,
    probing: idx,
    probes: [
      ...state.probes,
      { skillId: state.ladder[idx] as SkillId, asked: 0, correct: 0, passed: null },
    ],
  };
}

/**
 * Record the kid's answer to the current probe item. Returns the new state;
 * check `placementNextSkill` for what to ask next.
 */
export function answerPlacementItem(
  state: PlacementState,
  correct: boolean,
  config: PlacementConfig = DEFAULT_PLACEMENT_CONFIG,
): PlacementState {
  if (state.status !== 'in-progress' || state.probing === null) {
    throw new Error('Placement is not in progress');
  }
  const probes = [...state.probes];
  const openIdx = probes.length - 1;
  const probe = { ...(probes[openIdx] as (typeof probes)[number]) };
  probe.asked += 1;
  if (correct) probe.correct += 1;

  const totalAsked = state.totalAsked + 1;
  const failedAlready = probe.asked - probe.correct > config.itemsPerSkill - config.passThreshold;
  const finished = probe.asked >= config.itemsPerSkill || failedAlready;

  if (!finished) {
    // Budget check: out of items mid-probe → open probe fails (round down).
    if (totalAsked >= config.maxTotalItems) {
      probe.passed = false;
      probes[openIdx] = probe;
      const hi = state.probing - 1;
      return finish({ ...state, probes, totalAsked, hi: Math.min(state.hi, hi) });
    }
    probes[openIdx] = probe;
    return { ...state, probes, totalAsked };
  }

  probe.passed = probe.correct >= config.passThreshold;
  probes[openIdx] = probe;

  let { lo, hi } = state;
  if (probe.passed) lo = state.probing + 1;
  else hi = state.probing - 1;

  const next: PlacementState = { ...state, probes, totalAsked, lo, hi };

  if (lo > hi) return finish(next);
  if (totalAsked >= config.maxTotalItems) {
    // Budget exhausted with the search unresolved: round down — everything
    // not yet confirmed counts as unknown, so start at lo.
    return finish(next);
  }
  const mid = Math.floor((lo + hi) / 2);
  return openProbe(next, mid);
}

/**
 * Apply a completed placement to a profile: every skill whose canonical
 * order is below the placement start is marked provisionally mastered
 * (including non-placement-eligible skills sitting below it). Confirmation
 * reviews are due immediately, so the very next session starts by checking
 * the placement's assumptions.
 */
export function applyPlacement(
  profile: Profile,
  state: PlacementState,
  now: number,
  masteryConfig: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): Profile {
  if (state.status !== 'complete' || state.startAtLadderIndex === null) {
    throw new Error('Placement is not complete');
  }
  const startSkill = state.ladder[state.startAtLadderIndex];
  // Placed past the top of the ladder → everything is provisional.
  const startOrder = startSkill ? getSkill(startSkill).order : Number.POSITIVE_INFINITY;

  const skills = { ...profile.skills };
  const provisionalMarks = [...profile.provisionalMarks];
  for (const [skillId, skillState] of Object.entries(skills) as [SkillId, (typeof skills)[SkillId]][]) {
    if (getSkill(skillId).order < startOrder) {
      skills[skillId] = stepSkillState(skillState, { type: 'provisional', at: now }, masteryConfig);
      provisionalMarks.push({ skillId, at: now });
    }
  }
  return { ...profile, skills, provisionalMarks, placement: state, placementDone: true };
}

/** Skip placement entirely: start from the very beginning of the graph. */
export function skipPlacement(profile: Profile): Profile {
  return { ...profile, placement: null, placementDone: true };
}
