/**
 * Scheduler: decides what the kid does next.
 *
 * Rules:
 *  1. Due reviews ALWAYS come before new material. Confirmation reviews of
 *     provisionally-mastered skills come before ordinary spaced reviews
 *     (they guard the placement's assumptions), then by due time.
 *  2. New material is the FRONTIER skill: the lowest-order unlocked skill
 *     still being learned. One new skill at a time keeps practice focused.
 *  3. Within the frontier skill, the mastery machine dictates the activity:
 *     worked example → faded completion → independent practice (with worked
 *     examples re-shown after repeated struggle).
 */

import type { ExerciseItem, ItemPhase, PlannedActivity, Profile, SkillId } from './types.js';
import { SKILLS_IN_ORDER } from './skills.js';
import { nextActivityKind } from './mastery.js';
import { isUnlocked } from './profile.js';

/** Reviews due at `now`, in the order they should be run. */
export function dueReviews(profile: Profile, now: number): PlannedActivity[] {
  const due: { activity: PlannedActivity; dueAt: number; confirmation: boolean }[] = [];
  for (const def of SKILLS_IN_ORDER) {
    const s = profile.skills[def.id];
    if (s.reviewDueAt === null || s.reviewDueAt > now) continue;
    if (s.phase === 'provisional') {
      due.push({
        activity: { skillId: def.id, kind: 'confirmation-review' },
        dueAt: s.reviewDueAt,
        confirmation: true,
      });
    } else if (s.phase === 'mastered') {
      due.push({
        activity: { skillId: def.id, kind: 'review' },
        dueAt: s.reviewDueAt,
        confirmation: false,
      });
    }
  }
  due.sort(
    (a, b) => Number(b.confirmation) - Number(a.confirmation) || a.dueAt - b.dueAt,
  );
  return due.map((d) => d.activity);
}

/** The lowest-order unlocked skill still being learned, or null when
 * everything reachable is mastered/provisional. */
export function frontierSkill(profile: Profile): SkillId | null {
  for (const def of SKILLS_IN_ORDER) {
    const s = profile.skills[def.id];
    if (s.phase === 'mastered' || s.phase === 'provisional') continue;
    if (isUnlocked(profile, def.id)) return def.id;
  }
  return null;
}

/**
 * The single next thing to do. Call again after every attempt — state moves.
 * Returns null when there is nothing to do (no due reviews, no learnable
 * skill).
 */
export function nextActivity(profile: Profile, now: number): PlannedActivity | null {
  const reviews = dueReviews(profile, now);
  if (reviews.length > 0) return reviews[0] as PlannedActivity;
  const frontier = frontierSkill(profile);
  if (frontier === null) return null;
  const kind = nextActivityKind(profile.skills[frontier]);
  if (kind === null || kind === 'review' || kind === 'confirmation-review') return null;
  return { skillId: frontier, kind };
}

/** Preview of the session: all due reviews then the frontier activity.
 * Advisory only — the app should re-call nextActivity() after each attempt. */
export function planSession(profile: Profile, now: number): PlannedActivity[] {
  const plan = dueReviews(profile, now);
  const frontier = frontierSkill(profile);
  if (frontier !== null) {
    const kind = nextActivityKind(profile.skills[frontier]);
    if (kind !== null && kind !== 'review' && kind !== 'confirmation-review') {
      plan.push({ skillId: frontier, kind });
    }
  }
  return plan;
}

// ---------------------------------------------------------------------------
// Item selection
// ---------------------------------------------------------------------------

/** Which item phases can serve each planned activity kind. Reviews reuse
 * independent items; confirmation reviews use recognition items when
 * available (placement-consistent), falling back to independent. */
const PHASE_FOR_KIND: Record<PlannedActivity['kind'], ItemPhase[]> = {
  worked: ['worked'],
  faded: ['faded'],
  independent: ['independent'],
  review: ['independent'],
  'confirmation-review': ['independent', 'recognition'],
};

/** Band fallback order: the kid's own band first, then nearest neighbors. */
export function bandFallback(band: '3-4' | '5-6' | '7-8'): ('3-4' | '5-6' | '7-8')[] {
  switch (band) {
    case '3-4':
      return ['3-4', '5-6', '7-8'];
    case '5-6':
      return ['5-6', '3-4', '7-8'];
    case '7-8':
      return ['7-8', '5-6', '3-4'];
  }
}

/**
 * Pick the item to use for a planned activity: prefer the kid's band (with
 * fallback to adjacent bands), and among candidates prefer items never
 * attempted, then least-recently attempted. Deterministic.
 */
export function selectItem(
  items: readonly ExerciseItem[],
  profile: Profile,
  activity: PlannedActivity,
): ExerciseItem | null {
  const phases = PHASE_FOR_KIND[activity.kind];
  const lastUse = new Map<string, number>();
  for (const a of profile.attempts) {
    lastUse.set(a.itemId, a.at);
  }
  for (const band of bandFallback(profile.settings.band)) {
    for (const phase of phases) {
      const candidates = items.filter(
        (i) => i.skillId === activity.skillId && i.band === band && i.phase === phase,
      );
      if (candidates.length === 0) continue;
      candidates.sort((a, b) => {
        const ua = lastUse.get(a.id) ?? -1;
        const ub = lastUse.get(b.id) ?? -1;
        return ua - ub || a.id.localeCompare(b.id);
      });
      return candidates[0] as ExerciseItem;
    }
  }
  return null;
}
