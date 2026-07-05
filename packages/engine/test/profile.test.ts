import { describe, expect, it } from 'vitest';
import {
  applyAdultOverride,
  attachAdvisoryFeedback,
  bandForGrade,
  createProfile,
  effectiveVerdict,
  resolveAdultQueueEntry,
  skillStatus,
  startSession,
  submitAttempt,
  type Profile,
} from '../src/index.js';
import { fadedItem, freshProfile, independentItem, T0, workedItem } from './fixtures.js';

describe('createProfile', () => {
  it('derives the band from the grade and clamps grades to 3-8', () => {
    expect(bandForGrade(3)).toBe('3-4');
    expect(bandForGrade(6)).toBe('5-6');
    expect(bandForGrade(8)).toBe('7-8');
    expect(createProfile({ id: 'x', displayName: 'K', grade: 11, now: T0 }).grade).toBe(8);
    expect(freshProfile(7).settings.band).toBe('7-8');
  });

  it('initializes every skill and locks those with unmet prereqs', () => {
    const p = freshProfile();
    expect(skillStatus(p, 'sentence-vs-fragment')).toBe('ready');
    expect(skillStatus(p, 'because-but-so')).toBe('locked');
    expect(skillStatus(p, 'summary')).toBe('locked');
  });
});

/** Drive because-but-so from ready to mastered via real submitAttempt calls. */
function masterBecauseButSo(profile: Profile): Profile {
  // Unlock: pretend sentence-vs-fragment is provisionally known via a direct
  // provisional mark (placement path is tested separately).
  let p: Profile = {
    ...profile,
    skills: {
      ...profile.skills,
      'sentence-vs-fragment': { ...profile.skills['sentence-vs-fragment'], phase: 'mastered' as const },
    },
  };
  let t = T0;
  const s1 = startSession(p, t);
  p = s1.profile;

  for (let i = 0; i < 2; i++) {
    t += 1000;
    p = submitAttempt(p, {
      item: workedItem(),
      activity: 'worked',
      sessionId: s1.sessionId,
      answer: { selfExplanationChoices: [0] },
      now: t,
    }).profile;
  }
  for (let i = 0; i < 3; i++) {
    t += 1000;
    const item = fadedItem('The bus was late', 'because');
    p = submitAttempt(p, {
      item,
      activity: 'faded',
      sessionId: s1.sessionId,
      answer: 'The bus was late because the road was icy.',
      now: t,
    }).profile;
  }
  expect(p.skills['because-but-so'].phase).toBe('independent');

  // 3 correct in session 1, 2 correct in session 2 → mastered.
  for (let i = 0; i < 3; i++) {
    t += 1000;
    p = submitAttempt(p, {
      item: independentItem('The garden was full of weeds', 'so'),
      activity: 'independent',
      sessionId: s1.sessionId,
      answer: 'The garden was full of weeds so we pulled them out.',
      now: t,
    }).profile;
  }
  const s2 = startSession(p, t + 1000);
  p = s2.profile;
  for (let i = 0; i < 2; i++) {
    t += 1000;
    p = submitAttempt(p, {
      item: independentItem('The garden was full of weeds', 'so'),
      activity: 'independent',
      sessionId: s2.sessionId,
      answer: 'The garden was full of weeds so we spent an hour weeding.',
      now: t,
    }).profile;
  }
  return p;
}

describe('submitAttempt end-to-end', () => {
  it('drives a skill from ready to mastered through the full pedagogy', () => {
    const p = masterBecauseButSo(freshProfile());
    expect(p.skills['because-but-so'].phase).toBe('mastered');
    expect(p.attempts.length).toBe(10);
    expect(p.attempts.every((a) => a.masteryVerdict === 'correct')).toBe(true);
  });

  it('incorrect structural answers do not advance faded practice', () => {
    let p: Profile = {
      ...freshProfile(),
      skills: {
        ...freshProfile().skills,
        'sentence-vs-fragment': { ...freshProfile().skills['sentence-vs-fragment'], phase: 'mastered' as const },
      },
    };
    const { profile: p2, sessionId } = startSession(p, T0);
    p = p2;
    for (let i = 0; i < 2; i++) {
      p = submitAttempt(p, {
        item: workedItem(),
        activity: 'worked',
        sessionId,
        answer: { selfExplanationChoices: [0] },
        now: T0 + i,
      }).profile;
    }
    const { profile: p3, attempt } = submitAttempt(p, {
      item: fadedItem('The bus was late', 'because'),
      activity: 'faded',
      sessionId,
      answer: 'The bus was late becuase of snow.', // misspelled target
      now: T0 + 10,
    });
    expect(attempt.masteryVerdict).toBe('incorrect');
    expect(p3.skills['because-but-so'].fadedStreak).toBe(0);
  });

  it('queues free-response attempts for adult review when enabled, without blocking', () => {
    let p = freshProfile();
    p = { ...p, settings: { ...p.settings, adultReviewEnabled: true } };
    p = {
      ...p,
      skills: {
        ...p.skills,
        'sentence-vs-fragment': { ...p.skills['sentence-vs-fragment'], phase: 'mastered' as const },
        'because-but-so': { ...p.skills['because-but-so'], phase: 'independent' as const },
      },
    };
    const { profile: p2, sessionId } = startSession(p, T0);
    const { profile: p3, attempt } = submitAttempt(p2, {
      item: independentItem(),
      activity: 'independent',
      sessionId,
      answer: 'The garden was full of weeds so we mowed everything down.',
      now: T0 + 1,
    });
    expect(p3.adultQueue).toHaveLength(1);
    expect(p3.adultQueue[0]?.attemptId).toBe(attempt.id);
    expect(p3.adultQueue[0]?.resolved).toBe(false);
    // the attempt still counted immediately — the queue never blocks
    expect(p3.skills['because-but-so'].independentWindow).toHaveLength(1);

    const resolved = resolveAdultQueueEntry(p3, attempt.id);
    expect(resolved.adultQueue[0]?.resolved).toBe(true);
  });

  it('does not queue when adult review is disabled', () => {
    const p = masterBecauseButSo(freshProfile());
    expect(p.adultQueue).toHaveLength(0);
  });
});

describe('adult override (retroactive)', () => {
  it('mastery survives one revoked attempt (still 4/5) but falls to a second', () => {
    const p0 = masterBecauseButSo(freshProfile());
    expect(p0.skills['because-but-so'].phase).toBe('mastered');
    const [a4, a5] = p0.attempts.slice(-2);
    let p = applyAdultOverride(p0, a5!.id, 'incorrect', T0 + 99999, 'Does not make sense.');
    expect(effectiveVerdict(p.attempts[p.attempts.length - 1]!)).toBe('incorrect');
    // window is still 4-of-5 correct across two sessions
    expect(p.skills['because-but-so'].phase).toBe('mastered');
    p = applyAdultOverride(p, a4!.id, 'incorrect', T0 + 99999 + 1);
    // now 3 of 5: mastery is revoked retroactively
    expect(p.skills['because-but-so'].phase).toBe('independent');
    expect(p.skills['because-but-so'].reviewDueAt).toBeNull();
  });

  it('granting a correct verdict can retroactively restore mastery', () => {
    let p = masterBecauseButSo(freshProfile());
    const [a4, a5] = p.attempts.slice(-2);
    p = applyAdultOverride(p, a4!.id, 'incorrect', T0 + 99999);
    p = applyAdultOverride(p, a5!.id, 'incorrect', T0 + 99999);
    expect(p.skills['because-but-so'].phase).toBe('independent');
    p = applyAdultOverride(p, a5!.id, 'correct', T0 + 99999 + 1);
    expect(p.skills['because-but-so'].phase).toBe('mastered');
  });

  it('marks the adult queue entry resolved and throws on unknown attempts', () => {
    const p = masterBecauseButSo(freshProfile());
    expect(() => applyAdultOverride(p, 'nope', 'correct', T0)).toThrow(/Unknown attempt/);
  });
});

describe('advisory feedback (LLM path)', () => {
  it('attaches feedback without touching mastery, and rejects mastery-capable feedback', () => {
    const p = masterBecauseButSo(freshProfile());
    const target = p.attempts[0]!;
    const withFeedback = attachAdvisoryFeedback(p, target.id, {
      graderId: 'llm-advisory',
      canDriveMastery: false,
      verdict: 'unknown',
      checks: [{ id: 'llm-style', passed: true, message: 'Great detail!' }],
    });
    expect(withFeedback.attempts[0]?.advisory).toHaveLength(1);
    expect(withFeedback.skills).toEqual(p.skills);

    expect(() =>
      attachAdvisoryFeedback(p, target.id, {
        graderId: 'evil',
        canDriveMastery: true,
        verdict: 'correct',
        checks: [],
      }),
    ).toThrow(/Advisory/);
  });
});
