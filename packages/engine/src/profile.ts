/**
 * Profile: the per-kid state the app persists (in IndexedDB) and exports.
 *
 * Everything here is pure. Callers pass `now` explicitly; ids are derived
 * deterministically from profile state + time.
 */

import type {
  AttemptActivity,
  AttemptRecord,
  Band,
  ExerciseItem,
  GradeResult,
  MasteryConfig,
  Profile,
  SkillId,
  SkillState,
  Verdict,
} from './types.js';
import { getSkill, SKILLS } from './skills.js';
import {
  DEFAULT_MASTERY_CONFIG,
  initialSkillState,
  reduceSkillState,
  stepSkillState,
  type SkillEvent,
} from './mastery.js';
import { gradersForItem } from './grading/registry.js';
import { runGraderChain } from './grading/chain.js';

export const PROFILE_SCHEMA_VERSION = 1;

export function bandForGrade(grade: number): Band {
  if (grade <= 4) return '3-4';
  if (grade <= 6) return '5-6';
  return '7-8';
}

export interface CreateProfileInput {
  id: string;
  displayName: string;
  /** 3-8. */
  grade: number;
  now: number;
}

export function createProfile(input: CreateProfileInput): Profile {
  const grade = Math.min(Math.max(Math.round(input.grade), 3), 8);
  const skills = Object.fromEntries(
    SKILLS.map((s) => [s.id, initialSkillState(s.id)]),
  ) as Record<SkillId, SkillState>;
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: input.id,
    displayName: input.displayName,
    grade,
    settings: {
      band: bandForGrade(grade),
      llmGradingEnabled: false,
      adultReviewEnabled: false,
    },
    createdAt: input.now,
    placement: null,
    placementDone: false,
    provisionalMarks: [],
    skills,
    attempts: [],
    adultQueue: [],
    sessions: [],
  };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export function startSession(profile: Profile, now: number): { profile: Profile; sessionId: string } {
  const sessionId = `s${profile.sessions.length + 1}-${now}`;
  return {
    profile: { ...profile, sessions: [...profile.sessions, { id: sessionId, startedAt: now }] },
    sessionId,
  };
}

// ---------------------------------------------------------------------------
// Skill lock status
// ---------------------------------------------------------------------------

/** A skill is unlocked when every prerequisite is mastered or provisionally
 * mastered. */
export function isUnlocked(profile: Profile, skillId: SkillId): boolean {
  return getSkill(skillId).prereqs.every((p) => {
    const phase = profile.skills[p].phase;
    return phase === 'mastered' || phase === 'provisional';
  });
}

export type SkillStatus = SkillState['phase'] | 'locked';

export function skillStatus(profile: Profile, skillId: SkillId): SkillStatus {
  const state = profile.skills[skillId];
  if (state.phase === 'ready' && !isUnlocked(profile, skillId)) return 'locked';
  return state.phase;
}

// ---------------------------------------------------------------------------
// Attempts
// ---------------------------------------------------------------------------

export interface SubmitAttemptInput {
  item: ExerciseItem;
  activity: AttemptActivity;
  sessionId: string;
  answer: unknown;
  now: number;
}

export interface SubmitAttemptResult {
  profile: Profile;
  attempt: AttemptRecord;
}

/**
 * Grade an answer through the grader chain, record the attempt, and advance
 * the skill's mastery state. This is the single write path for practice.
 */
export function submitAttempt(
  profile: Profile,
  input: SubmitAttemptInput,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): SubmitAttemptResult {
  const { item, activity, sessionId, answer, now } = input;
  const chain = gradersForItem(item, profile.settings);
  const { grades, masteryVerdict } = runGraderChain(chain, item, answer);

  const attempt: AttemptRecord = {
    id: `a${profile.attempts.length + 1}-${now}`,
    skillId: item.skillId,
    itemId: item.id,
    activity,
    sessionId,
    at: now,
    answer,
    grades,
    masteryVerdict,
  };

  const skillState = stepSkillState(
    profile.skills[item.skillId],
    {
      type: 'attempt',
      activity,
      verdict: masteryVerdict,
      sessionId,
      attemptId: attempt.id,
      at: now,
    },
    config,
  );

  const wantsAdultReview =
    profile.settings.adultReviewEnabled &&
    grades.some((g) =>
      g.graderId === 'adult-review-queue' &&
      g.checks.some((c) => c.id === 'adult-review-requested' && c.passed),
    );

  const next: Profile = {
    ...profile,
    attempts: [...profile.attempts, attempt],
    skills: { ...profile.skills, [item.skillId]: skillState },
    adultQueue: wantsAdultReview
      ? [
          ...profile.adultQueue,
          {
            attemptId: attempt.id,
            skillId: item.skillId,
            itemId: item.id,
            queuedAt: now,
            resolved: false,
          },
        ]
      : profile.adultQueue,
  };

  return { profile: next, attempt };
}

// ---------------------------------------------------------------------------
// Adult override (retroactive) & advisory feedback
// ---------------------------------------------------------------------------

/** The verdict an attempt contributes to mastery, after any adult override. */
export function effectiveVerdict(attempt: AttemptRecord): Verdict {
  return attempt.adultOverride?.verdict ?? attempt.masteryVerdict;
}

/** Chronological event history for one skill (provisional marks + attempts,
 * with overrides applied). */
export function skillEvents(profile: Profile, skillId: SkillId): SkillEvent[] {
  const events: SkillEvent[] = [];
  for (const mark of profile.provisionalMarks) {
    if (mark.skillId === skillId) events.push({ type: 'provisional', at: mark.at });
  }
  for (const a of profile.attempts) {
    if (a.skillId !== skillId) continue;
    events.push({
      type: 'attempt',
      activity: a.activity,
      verdict: effectiveVerdict(a),
      sessionId: a.sessionId,
      attemptId: a.id,
      at: a.at,
    });
  }
  // Stable chronological order; provisional marks sort before attempts at
  // the same timestamp.
  return events.sort((x, y) => x.at - y.at || (x.type === 'provisional' ? -1 : 0) - (y.type === 'provisional' ? -1 : 0));
}

/**
 * An adult retroactively overrides an attempt's verdict. The skill's mastery
 * state is rebuilt from the (now-corrected) event history, so an override
 * can grant or revoke mastery after the fact. Never blocks a session — the
 * kid may have kept working; later attempts are replayed on top.
 */
export function applyAdultOverride(
  profile: Profile,
  attemptId: string,
  verdict: 'correct' | 'incorrect',
  now: number,
  note?: string,
  config: MasteryConfig = DEFAULT_MASTERY_CONFIG,
): Profile {
  const idx = profile.attempts.findIndex((a) => a.id === attemptId);
  if (idx < 0) throw new Error(`Unknown attempt: ${attemptId}`);
  const target = profile.attempts[idx] as AttemptRecord;
  const attempts = [...profile.attempts];
  attempts[idx] = {
    ...target,
    adultOverride: { verdict, at: now, ...(note !== undefined ? { note } : {}) },
  };
  const withAttempts: Profile = {
    ...profile,
    attempts,
    adultQueue: profile.adultQueue.map((q) =>
      q.attemptId === attemptId ? { ...q, resolved: true } : q,
    ),
  };
  const rebuilt = reduceSkillState(target.skillId, skillEvents(withAttempts, target.skillId), config);
  return { ...withAttempts, skills: { ...withAttempts.skills, [target.skillId]: rebuilt } };
}

/** Mark an adult-queue entry reviewed without changing the verdict. */
export function resolveAdultQueueEntry(profile: Profile, attemptId: string): Profile {
  return {
    ...profile,
    adultQueue: profile.adultQueue.map((q) =>
      q.attemptId === attemptId ? { ...q, resolved: true } : q,
    ),
  };
}

/** Attach advisory feedback (e.g. async opt-in LLM grading) to a past
 * attempt. Feedback only — mastery state is untouched by design. */
export function attachAdvisoryFeedback(
  profile: Profile,
  attemptId: string,
  feedback: GradeResult,
): Profile {
  if (feedback.canDriveMastery) {
    throw new Error('Advisory feedback must have canDriveMastery=false');
  }
  const attempts = profile.attempts.map((a) =>
    a.id === attemptId ? { ...a, advisory: [...(a.advisory ?? []), feedback] } : a,
  );
  return { ...profile, attempts };
}
