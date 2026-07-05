/**
 * Mastery state machine.
 *
 * Instructional sequence per skill (explicit instruction with fading):
 *
 *   ready → worked → faded → independent → mastered (spaced review)
 *
 * - worked:      study N worked examples (with embedded self-explanation).
 * - faded:       completion problems; a streak of correct answers advances.
 * - independent: full problems. Mastery = at least `independentRequiredCorrect`
 *                of the last `independentWindow` attempts correct AND the
 *                correct attempts in that window span at least
 *                `independentMinSessions` distinct sessions.
 *                Repeated struggle (a miss streak) re-shows one worked example.
 * - mastered:    spaced review at expanding intervals (1/3/7/21/60 days).
 *                A failed review drops one interval level; repeated failure at
 *                the bottom level demotes the skill back to re-teaching.
 * - provisional: placement said probably-known. Confirmation reviews start
 *                immediately; passing enough of them promotes to mastered,
 *                failing any demotes to full re-teaching (conservative).
 *
 * The machine is a pure fold over per-skill events. State is derived from the
 * attempt log, which is the source of truth — this is what makes retroactive
 * adult overrides possible: flip the verdict on a past attempt and re-fold.
 *
 * Only verdicts from mastery-capable graders (deterministic / structural)
 * ever reach this machine; advisory graders (self-check, adult queue
 * feedback, LLM) produce feedback only. 'unknown' verdicts are recorded in
 * the attempt log but are no-ops here.
 */

import type {
  AttemptActivity,
  MasteryConfig,
  SkillId,
  SkillState,
  Verdict,
} from './types.js';
import { REVIEW_INTERVALS_DAYS } from './types.js';

export const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_MASTERY_CONFIG: MasteryConfig = {
  workedExamplesToAdvance: 2,
  fadedStreakToAdvance: 3,
  independentWindow: 5,
  independentRequiredCorrect: 4,
  independentMinSessions: 2,
  struggleMissStreak: 3,
  reviewIntervalsDays: REVIEW_INTERVALS_DAYS,
  reviewFailuresToDemoteSkill: 2,
  provisionalConfirmations: 2,
  provisionalFirstReviewDays: 0,
  provisionalConfirmedStartLevel: 1,
};

/** Everything that can move a single skill's state. */
export type SkillEvent =
  /** Placement marked this skill provisionally mastered. */
  | { type: 'provisional'; at: number }
  /** A graded attempt. `verdict` is the mastery verdict (already resolved
   * through the grader chain and any adult override). */
  | {
      type: 'attempt';
      activity: AttemptActivity;
      verdict: Verdict;
      sessionId: string;
      attemptId: string;
      at: number;
    };

export function initialSkillState(skillId: SkillId): SkillState {
  return {
    skillId,
    phase: 'ready',
    workedCompleted: 0,
    fadedStreak: 0,
    independentWindow: [],
    independentMissStreak: 0,
    reshowWorked: false,
    reviewLevel: 0,
    reviewDueAt: null,
    reviewMissStreak: 0,
    confirmationsPassed: 0,
    masteredAt: null,
  };
}

function intervalMs(config: MasteryConfig, level: number): number {
  const days = config.reviewIntervalsDays[
    Math.min(Math.max(level, 0), config.reviewIntervalsDays.length - 1)
  ];
  return (days ?? 1) * DAY_MS;
}

function windowSatisfiesMastery(state: SkillState, config: MasteryConfig): boolean {
  const window = state.independentWindow;
  if (window.length < config.independentWindow) return false;
  const correct = window.filter((w) => w.correct);
  if (correct.length < config.independentRequiredCorrect) return false;
  const sessions = new Set(correct.map((w) => w.sessionId));
  return sessions.size >= config.independentMinSessions;
}

function enterMastered(state: SkillState, config: MasteryConfig, at: number): SkillState {
  return {
    ...state,
    phase: 'mastered',
    reviewLevel: 0,
    reviewMissStreak: 0,
    reviewDueAt: at + intervalMs(config, 0),
    masteredAt: state.masteredAt ?? at,
    reshowWorked: false,
    independentMissStreak: 0,
  };
}

/** Demote to full re-teaching (used for failed confirmations and for
 * repeated review failure at the bottom interval). Conservative: the kid
 * re-enters at worked examples; earlier history no longer counts. */
function demoteToWorked(state: SkillState): SkillState {
  return {
    ...state,
    phase: 'worked',
    workedCompleted: 0,
    fadedStreak: 0,
    independentWindow: [],
    independentMissStreak: 0,
    reshowWorked: false,
    reviewLevel: 0,
    reviewDueAt: null,
    reviewMissStreak: 0,
    confirmationsPassed: 0,
  };
}

/**
 * Advance a skill's state by one event. Pure; returns a new state.
 * Events must be applied in chronological order.
 */
export function stepSkillState(
  state: SkillState,
  event: SkillEvent,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): SkillState {
  if (event.type === 'provisional') {
    // Placement only marks skills that haven't been worked on.
    if (state.phase !== 'ready') return state;
    return {
      ...state,
      phase: 'provisional',
      confirmationsPassed: 0,
      reviewDueAt: event.at + config.provisionalFirstReviewDays * DAY_MS,
    };
  }

  const { activity, verdict, at } = event;

  // Placement attempts never move the mastery machine.
  if (activity === 'placement') return state;

  switch (state.phase) {
    case 'ready':
    case 'worked': {
      if (activity !== 'worked') return state;
      const workedCompleted = state.workedCompleted + 1;
      if (workedCompleted >= config.workedExamplesToAdvance) {
        return { ...state, phase: 'faded', workedCompleted, fadedStreak: 0 };
      }
      return { ...state, phase: 'worked', workedCompleted };
    }

    case 'faded': {
      // A worked example completed while in faded (e.g. after demotion
      // re-teach ordering quirks) just counts as study; no transition.
      if (activity === 'worked') return { ...state, workedCompleted: state.workedCompleted + 1 };
      if (activity !== 'faded' || verdict === 'unknown') return state;
      if (verdict === 'correct') {
        const fadedStreak = state.fadedStreak + 1;
        if (fadedStreak >= config.fadedStreakToAdvance) {
          return {
            ...state,
            phase: 'independent',
            fadedStreak,
            independentWindow: [],
            independentMissStreak: 0,
            reshowWorked: false,
          };
        }
        return { ...state, fadedStreak };
      }
      return { ...state, fadedStreak: 0 };
    }

    case 'independent': {
      if (activity === 'worked') {
        // Re-shown worked example after struggle: clears the flag and the
        // miss streak, then independent practice resumes.
        return {
          ...state,
          workedCompleted: state.workedCompleted + 1,
          reshowWorked: false,
          independentMissStreak: 0,
        };
      }
      if (activity !== 'independent' || verdict === 'unknown') return state;
      const entry = {
        correct: verdict === 'correct',
        sessionId: event.sessionId,
        attemptId: event.attemptId,
      };
      const independentWindow = [...state.independentWindow, entry].slice(
        -config.independentWindow,
      );
      const independentMissStreak = verdict === 'correct' ? 0 : state.independentMissStreak + 1;
      const next: SkillState = {
        ...state,
        independentWindow,
        independentMissStreak,
        reshowWorked:
          state.reshowWorked || independentMissStreak >= config.struggleMissStreak,
      };
      if (windowSatisfiesMastery(next, config)) {
        return enterMastered(next, config, at);
      }
      return next;
    }

    case 'provisional': {
      if (activity !== 'review' || verdict === 'unknown') return state;
      if (verdict === 'correct') {
        const confirmationsPassed = state.confirmationsPassed + 1;
        if (confirmationsPassed >= config.provisionalConfirmations) {
          const level = config.provisionalConfirmedStartLevel;
          return {
            ...state,
            phase: 'mastered',
            confirmationsPassed,
            reviewLevel: level,
            reviewMissStreak: 0,
            reviewDueAt: at + intervalMs(config, level),
            masteredAt: state.masteredAt ?? at,
          };
        }
        // Next confirmation after a short interval (1 day).
        return { ...state, confirmationsPassed, reviewDueAt: at + DAY_MS };
      }
      // Conservative: any failed confirmation → full re-teaching.
      return demoteToWorked(state);
    }

    case 'mastered': {
      if (activity !== 'review' || verdict === 'unknown') return state;
      if (verdict === 'correct') {
        const reviewLevel = Math.min(
          state.reviewLevel + 1,
          config.reviewIntervalsDays.length - 1,
        );
        return {
          ...state,
          reviewLevel,
          reviewMissStreak: 0,
          reviewDueAt: at + intervalMs(config, reviewLevel),
        };
      }
      if (state.reviewLevel === 0) {
        // Failing at the shortest interval repeatedly means the skill is
        // gone — re-teach it.
        const reviewMissStreak = state.reviewMissStreak + 1;
        if (reviewMissStreak >= config.reviewFailuresToDemoteSkill) {
          return demoteToWorked(state);
        }
        return { ...state, reviewMissStreak, reviewDueAt: at + intervalMs(config, 0) };
      }
      // Failing higher up the ladder drops one interval level.
      const reviewLevel = state.reviewLevel - 1;
      return {
        ...state,
        reviewLevel,
        reviewMissStreak: 0,
        reviewDueAt: at + intervalMs(config, reviewLevel),
      };
    }

    case 'locked':
      // 'locked' is a presentation-layer status computed from the skill
      // graph; the reducer itself never produces or consumes it.
      return state;
  }
}

/** Rebuild a skill's state from scratch from its full event history.
 * Used after adult overrides retroactively change past verdicts. */
export function reduceSkillState(
  skillId: SkillId,
  events: readonly SkillEvent[],
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): SkillState {
  let state = initialSkillState(skillId);
  for (const e of events) state = stepSkillState(state, e, config);
  return state;
}

/** The kind of activity this skill needs next (ignoring due-ness; the
 * scheduler decides *when* reviews happen). */
export function nextActivityKind(
  state: SkillState,
): 'worked' | 'faded' | 'independent' | 'review' | 'confirmation-review' | null {
  switch (state.phase) {
    case 'ready':
    case 'worked':
      return 'worked';
    case 'faded':
      return 'faded';
    case 'independent':
      return state.reshowWorked ? 'worked' : 'independent';
    case 'provisional':
      return 'confirmation-review';
    case 'mastered':
      return 'review';
    case 'locked':
      return null;
  }
}

/** True when the mastery verdict of `verdict` should count toward mastery
 * for the given activity (i.e. the activity is graded practice). */
export function isGradedActivity(activity: AttemptActivity): boolean {
  return activity === 'faded' || activity === 'independent' || activity === 'review';
}

export type { Verdict };
