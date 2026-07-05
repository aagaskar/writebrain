import { describe, expect, it } from 'vitest';
import {
  answerPlacementItem,
  applyPlacement,
  DEFAULT_PLACEMENT_CONFIG,
  dueReviews,
  getSkill,
  gradePrior,
  PLACEMENT_LADDER,
  placementNextSkill,
  skipPlacement,
  startPlacement,
  type PlacementState,
  type SkillId,
} from '../src/index.js';
import { freshProfile, T0 } from './fixtures.js';

const cfg = DEFAULT_PLACEMENT_CONFIG;

/** Simulate a kid who reliably knows every ladder skill with order below
 * `knowsBelowOrder` and misses everything above. */
function runPlacement(grade: number, knowsBelowOrder: number): PlacementState {
  let state = startPlacement(grade);
  let guard = 0;
  while (state.status === 'in-progress') {
    const skill = placementNextSkill(state);
    if (!skill) throw new Error('probing with no skill');
    const knows = getSkill(skill).order < knowsBelowOrder;
    state = answerPlacementItem(state, knows, cfg);
    if (++guard > 100) throw new Error('placement did not terminate');
  }
  return state;
}

describe('gradePrior', () => {
  it('starts grade 3 at the bottom and clamps to the ladder', () => {
    expect(gradePrior(3, PLACEMENT_LADDER.length)).toBe(0);
    const top = gradePrior(8, PLACEMENT_LADDER.length);
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(PLACEMENT_LADDER.length);
  });
});

describe('adaptive placement search', () => {
  it('a kid who knows nothing places at the very beginning', () => {
    const state = runPlacement(3, -1);
    expect(state.startAtLadderIndex).toBe(0);
  });

  it('a kid who knows everything places past the top of the ladder', () => {
    const state = runPlacement(8, Number.POSITIVE_INFINITY);
    expect(state.startAtLadderIndex).toBe(PLACEMENT_LADDER.length);
  });

  it('finds the exact boundary for a middle kid regardless of grade prior', () => {
    // knows sentence work through because-but-so (order < 4)
    for (const grade of [3, 5, 8]) {
      const state = runPlacement(grade, 4);
      const startSkill = state.ladder[state.startAtLadderIndex!];
      expect(startSkill).toBe('subordinating-openers');
    }
  });

  it('stays within the item budget', () => {
    for (const knows of [-1, 3, 7, Number.POSITIVE_INFINITY]) {
      const state = runPlacement(6, knows as number);
      expect(state.totalAsked).toBeLessThanOrEqual(cfg.maxTotalItems);
    }
  });

  it('requires ALL probe items correct to credit a skill (conservative)', () => {
    let state = startPlacement(3); // starts probing index 0
    state = answerPlacementItem(state, true, cfg);
    state = answerPlacementItem(state, false, cfg); // 1/2 → fail
    // failing the bottom skill ends the search immediately: start at 0
    expect(state.status).toBe('complete');
    expect(state.startAtLadderIndex).toBe(0);
  });

  it('rounds down when the budget runs out mid-probe', () => {
    const tiny = { ...cfg, maxTotalItems: 3 };
    let state = startPlacement(8); // prior lands mid-ladder
    state = answerPlacementItem(state, true, tiny);
    state = answerPlacementItem(state, true, tiny); // probe 1 passed, lo moves up
    state = answerPlacementItem(state, true, tiny); // budget exhausted mid-probe → fail open probe
    expect(state.status).toBe('complete');
    // start index equals lo from the one completed probe; the interrupted
    // probe counted as a failure (round down, never up)
    const firstProbeIdx = state.ladder.indexOf(state.probes[0]!.skillId);
    expect(state.startAtLadderIndex).toBe(firstProbeIdx + 1);
  });

  it('throws when answering a finished placement', () => {
    const state = runPlacement(3, -1);
    expect(() => answerPlacementItem(state, true, cfg)).toThrow();
  });
});

describe('applyPlacement', () => {
  it('marks every skill below the start provisionally mastered, including non-eligible ones', () => {
    const p = freshProfile(8);
    // Kid knows everything below 'revision' (order 12); draft-from-outline
    // (order 11) is not placement-eligible but sits below the boundary.
    const state = runPlacement(8, 12);
    expect(state.ladder[state.startAtLadderIndex!]).toBe('revision');
    const placed = applyPlacement(p, state, T0);
    expect(placed.skills['draft-from-outline'].phase).toBe('provisional');
    expect(placed.skills['because-but-so'].phase).toBe('provisional');
    expect(placed.skills['revision'].phase).toBe('ready');
    expect(placed.skills['summary'].phase).toBe('ready');
    expect(placed.placementDone).toBe(true);
    expect(placed.provisionalMarks.length).toBeGreaterThan(0);
  });

  it('provisional skills get immediate confirmation reviews', () => {
    const p = freshProfile(5);
    const state = runPlacement(5, 4);
    const placed = applyPlacement(p, state, T0);
    const reviews = dueReviews(placed, T0);
    expect(reviews.length).toBeGreaterThan(0);
    expect(reviews.every((r) => r.kind === 'confirmation-review')).toBe(true);
    // confirmation reviews run in skill order (foundations first)
    const orders = reviews.map((r) => getSkill(r.skillId).order);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
  });

  it('placing at the very bottom marks nothing provisional', () => {
    const p = freshProfile(3);
    const state = runPlacement(3, -1);
    const placed = applyPlacement(p, state, T0);
    const phases = (Object.keys(placed.skills) as SkillId[]).map((id) => placed.skills[id].phase);
    expect(phases.every((ph) => ph === 'ready')).toBe(true);
  });

  it('skipPlacement just marks placement done', () => {
    const p = skipPlacement(freshProfile());
    expect(p.placementDone).toBe(true);
    expect(p.placement).toBeNull();
    expect(p.skills['sentence-vs-fragment'].phase).toBe('ready');
  });
});
