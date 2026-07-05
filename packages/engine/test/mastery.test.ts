import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  DEFAULT_MASTERY_CONFIG,
  initialSkillState,
  nextActivityKind,
  reduceSkillState,
  stepSkillState,
  type SkillEvent,
  type SkillState,
} from '../src/index.js';
import { T0 } from './fixtures.js';

const cfg = DEFAULT_MASTERY_CONFIG;

function attempt(
  overrides: Partial<Extract<SkillEvent, { type: 'attempt' }>> = {},
): SkillEvent {
  return {
    type: 'attempt',
    activity: 'independent',
    verdict: 'correct',
    sessionId: 's1',
    attemptId: 'a1',
    at: T0,
    ...overrides,
  };
}

function apply(state: SkillState, events: SkillEvent[]): SkillState {
  return events.reduce((s, e) => stepSkillState(s, e, cfg), state);
}

/** Drive a fresh skill to the independent phase. */
function toIndependent(): SkillState {
  let s = initialSkillState('because-but-so');
  s = apply(s, [
    attempt({ activity: 'worked' }),
    attempt({ activity: 'worked' }),
    attempt({ activity: 'faded', verdict: 'correct' }),
    attempt({ activity: 'faded', verdict: 'correct' }),
    attempt({ activity: 'faded', verdict: 'correct' }),
  ]);
  expect(s.phase).toBe('independent');
  return s;
}

describe('worked → faded → independent progression', () => {
  it('advances to faded after the configured number of worked examples', () => {
    let s = initialSkillState('because-but-so');
    s = stepSkillState(s, attempt({ activity: 'worked' }), cfg);
    expect(s.phase).toBe('worked');
    s = stepSkillState(s, attempt({ activity: 'worked' }), cfg);
    expect(s.phase).toBe('faded');
  });

  it('requires a consecutive faded streak; a miss resets it', () => {
    let s = initialSkillState('because-but-so');
    s = apply(s, [attempt({ activity: 'worked' }), attempt({ activity: 'worked' })]);
    s = apply(s, [
      attempt({ activity: 'faded', verdict: 'correct' }),
      attempt({ activity: 'faded', verdict: 'correct' }),
      attempt({ activity: 'faded', verdict: 'incorrect' }),
    ]);
    expect(s.phase).toBe('faded');
    expect(s.fadedStreak).toBe(0);
    s = apply(s, [
      attempt({ activity: 'faded', verdict: 'correct' }),
      attempt({ activity: 'faded', verdict: 'correct' }),
      attempt({ activity: 'faded', verdict: 'correct' }),
    ]);
    expect(s.phase).toBe('independent');
  });

  it('ignores unknown verdicts entirely', () => {
    let s = initialSkillState('because-but-so');
    s = apply(s, [attempt({ activity: 'worked' }), attempt({ activity: 'worked' })]);
    const before = s;
    s = stepSkillState(s, attempt({ activity: 'faded', verdict: 'unknown' }), cfg);
    expect(s).toEqual(before);
  });

  it('ignores placement attempts', () => {
    const s = initialSkillState('because-but-so');
    expect(stepSkillState(s, attempt({ activity: 'placement' }), cfg)).toEqual(s);
  });
});

describe('mastery window (4 of last 5 across ≥2 sessions)', () => {
  it('masters with 4/5 correct spanning two sessions', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'incorrect', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
    ]);
    expect(s.phase).toBe('independent');
    s = stepSkillState(s, attempt({ verdict: 'correct', sessionId: 's2', at: T0 + 1000 }), cfg);
    expect(s.phase).toBe('mastered');
    expect(s.reviewLevel).toBe(0);
    expect(s.reviewDueAt).toBe(T0 + 1000 + 1 * DAY_MS);
  });

  it('does NOT master with 5/5 correct all in one session', () => {
    let s = toIndependent();
    for (let i = 0; i < 5; i++) {
      s = stepSkillState(s, attempt({ verdict: 'correct', sessionId: 'only' }), cfg);
    }
    expect(s.phase).toBe('independent');
    // one more correct in a second session completes the requirement
    s = stepSkillState(s, attempt({ verdict: 'correct', sessionId: 'later' }), cfg);
    expect(s.phase).toBe('mastered');
  });

  it('does not master with only 3/5 correct', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'incorrect', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
      attempt({ verdict: 'incorrect', sessionId: 's2' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
    ]);
    expect(s.phase).toBe('independent');
  });

  it('needs a full window before mastery can trigger', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
    ]);
    expect(s.phase).toBe('independent');
  });
});

describe('struggle → re-show worked example', () => {
  it('flags a worked example after 3 consecutive independent misses', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'incorrect' }),
      attempt({ verdict: 'incorrect' }),
    ]);
    expect(s.reshowWorked).toBe(false);
    expect(nextActivityKind(s)).toBe('independent');
    s = stepSkillState(s, attempt({ verdict: 'incorrect' }), cfg);
    expect(s.reshowWorked).toBe(true);
    expect(nextActivityKind(s)).toBe('worked');
  });

  it('completing the re-shown worked example clears the flag and resumes independent practice', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'incorrect' }),
      attempt({ verdict: 'incorrect' }),
      attempt({ verdict: 'incorrect' }),
    ]);
    s = stepSkillState(s, attempt({ activity: 'worked' }), cfg);
    expect(s.phase).toBe('independent');
    expect(s.reshowWorked).toBe(false);
    expect(s.independentMissStreak).toBe(0);
    expect(nextActivityKind(s)).toBe('independent');
  });

  it('a correct answer resets the miss streak', () => {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'incorrect' }),
      attempt({ verdict: 'incorrect' }),
      attempt({ verdict: 'correct' }),
      attempt({ verdict: 'incorrect' }),
    ]);
    expect(s.reshowWorked).toBe(false);
  });
});

describe('spaced review ladder', () => {
  function mastered(): SkillState {
    let s = toIndependent();
    s = apply(s, [
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's1' }),
      attempt({ verdict: 'correct', sessionId: 's2' }),
      attempt({ verdict: 'correct', sessionId: 's2', at: T0 }),
    ]);
    expect(s.phase).toBe('mastered');
    return s;
  }

  it('expands intervals 1 → 3 → 7 → 21 → 60 on passed reviews and caps at 60', () => {
    let s = mastered();
    const expected = [3, 7, 21, 60, 60, 60];
    let at = T0;
    for (const days of expected) {
      at += DAY_MS;
      s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at }), cfg);
      expect(s.phase).toBe('mastered');
      expect(s.reviewDueAt).toBe(at + days * DAY_MS);
    }
    expect(s.reviewLevel).toBe(4);
  });

  it('a failed review drops one interval level', () => {
    let s = mastered();
    // climb to level 2 (7 days)
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 + DAY_MS }), cfg);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 + 4 * DAY_MS }), cfg);
    expect(s.reviewLevel).toBe(2);
    const failAt = T0 + 11 * DAY_MS;
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: failAt }), cfg);
    expect(s.phase).toBe('mastered');
    expect(s.reviewLevel).toBe(1);
    expect(s.reviewDueAt).toBe(failAt + 3 * DAY_MS);
  });

  it('repeated failure at the bottom interval demotes to full re-teaching', () => {
    let s = mastered();
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: T0 + DAY_MS }), cfg);
    expect(s.phase).toBe('mastered');
    expect(s.reviewMissStreak).toBe(1);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: T0 + 2 * DAY_MS }), cfg);
    expect(s.phase).toBe('worked');
    expect(s.independentWindow).toEqual([]);
    expect(s.reviewDueAt).toBeNull();
  });

  it('a passed review resets the miss streak', () => {
    let s = mastered();
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: T0 + DAY_MS }), cfg);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 + 2 * DAY_MS }), cfg);
    expect(s.reviewMissStreak).toBe(0);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: T0 + 5 * DAY_MS }), cfg);
    expect(s.phase).toBe('mastered'); // streak restarted, no demotion yet
  });
});

describe('provisional mastery (from placement)', () => {
  function provisional(): SkillState {
    const s = stepSkillState(
      initialSkillState('because-but-so'),
      { type: 'provisional', at: T0 },
      cfg,
    );
    expect(s.phase).toBe('provisional');
    expect(s.reviewDueAt).toBe(T0); // due immediately
    return s;
  }

  it('promotes to mastered after the configured confirmations, entering the ladder at 3 days', () => {
    let s = provisional();
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 }), cfg);
    expect(s.phase).toBe('provisional');
    expect(s.reviewDueAt).toBe(T0 + DAY_MS);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 + DAY_MS }), cfg);
    expect(s.phase).toBe('mastered');
    expect(s.reviewLevel).toBe(1);
    expect(s.reviewDueAt).toBe(T0 + DAY_MS + 3 * DAY_MS);
  });

  it('any failed confirmation demotes to full teaching (conservative)', () => {
    let s = provisional();
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'correct', at: T0 }), cfg);
    s = stepSkillState(s, attempt({ activity: 'review', verdict: 'incorrect', at: T0 + DAY_MS }), cfg);
    expect(s.phase).toBe('worked');
    expect(s.confirmationsPassed).toBe(0);
    expect(nextActivityKind(s)).toBe('worked');
  });

  it('provisional marking only applies to untouched skills', () => {
    let s = initialSkillState('because-but-so');
    s = stepSkillState(s, attempt({ activity: 'worked' }), cfg);
    const after = stepSkillState(s, { type: 'provisional', at: T0 }, cfg);
    expect(after).toEqual(s);
  });
});

describe('reduceSkillState', () => {
  it('rebuilding from events matches stepwise application', () => {
    const events: SkillEvent[] = [
      attempt({ activity: 'worked', at: T0 }),
      attempt({ activity: 'worked', at: T0 + 1 }),
      attempt({ activity: 'faded', verdict: 'correct', at: T0 + 2 }),
      attempt({ activity: 'faded', verdict: 'incorrect', at: T0 + 3 }),
      attempt({ activity: 'faded', verdict: 'correct', at: T0 + 4 }),
      attempt({ activity: 'faded', verdict: 'correct', at: T0 + 5 }),
      attempt({ activity: 'faded', verdict: 'correct', at: T0 + 6 }),
      attempt({ verdict: 'correct', sessionId: 'sA', at: T0 + 7 }),
      attempt({ verdict: 'incorrect', sessionId: 'sA', at: T0 + 8 }),
    ];
    const stepwise = apply(initialSkillState('because-but-so'), events);
    const reduced = reduceSkillState('because-but-so', events, cfg);
    expect(reduced).toEqual(stepwise);
  });
});
