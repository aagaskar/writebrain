import { describe, expect, it } from 'vitest';
import {
  bandFallback,
  dueReviews,
  frontierSkill,
  nextActivity,
  planSession,
  selectItem,
  startSession,
  submitAttempt,
  type Profile,
  type SkillId,
} from '../src/index.js';
import { DAY, freshProfile, independentItem, T0 } from './fixtures.js';

function withPhase(p: Profile, skillId: SkillId, patch: Partial<Profile['skills'][SkillId]>): Profile {
  return { ...p, skills: { ...p.skills, [skillId]: { ...p.skills[skillId], ...patch } } };
}

describe('frontier + nextActivity', () => {
  it('starts a brand-new profile on the first skill with a worked example', () => {
    const p = freshProfile();
    expect(frontierSkill(p)).toBe('sentence-vs-fragment');
    expect(nextActivity(p, T0)).toEqual({ skillId: 'sentence-vs-fragment', kind: 'worked' });
  });

  it('moves the frontier past mastered/provisional skills, one skill at a time', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', { phase: 'mastered' });
    // unscramble, kernel-expansion, because-but-so all unlock; lowest order wins
    expect(frontierSkill(p)).toBe('sentence-unscramble');
    p = withPhase(p, 'sentence-unscramble', { phase: 'provisional' });
    expect(frontierSkill(p)).toBe('kernel-expansion');
  });

  it('returns null when everything reachable is mastered', () => {
    let p = freshProfile();
    for (const id of Object.keys(p.skills) as SkillId[]) {
      p = withPhase(p, id, { phase: 'mastered' });
    }
    expect(frontierSkill(p)).toBeNull();
    expect(nextActivity(p, T0)).toBeNull();
  });
});

describe('review priority', () => {
  it('due reviews always come before new material', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', {
      phase: 'mastered',
      reviewDueAt: T0 - 1000,
      reviewLevel: 1,
    });
    const next = nextActivity(p, T0);
    expect(next).toEqual({ skillId: 'sentence-vs-fragment', kind: 'review' });
  });

  it('not-yet-due reviews do not preempt learning', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', {
      phase: 'mastered',
      reviewDueAt: T0 + DAY,
    });
    expect(nextActivity(p, T0)?.kind).toBe('worked');
    expect(nextActivity(p, T0)?.skillId).toBe('sentence-unscramble');
  });

  it('confirmation reviews of provisional skills come before ordinary reviews', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', {
      phase: 'mastered',
      reviewDueAt: T0 - 5000, // older due date
    });
    p = withPhase(p, 'sentence-unscramble', {
      phase: 'provisional',
      reviewDueAt: T0 - 1000,
    });
    const reviews = dueReviews(p, T0);
    expect(reviews[0]).toEqual({ skillId: 'sentence-unscramble', kind: 'confirmation-review' });
    expect(reviews[1]).toEqual({ skillId: 'sentence-vs-fragment', kind: 'review' });
  });

  it('ordinary reviews run oldest-due first', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', { phase: 'mastered', reviewDueAt: T0 - 1 });
    p = withPhase(p, 'kernel-expansion', { phase: 'mastered', reviewDueAt: T0 - 100 });
    const reviews = dueReviews(p, T0);
    expect(reviews.map((r) => r.skillId)).toEqual(['kernel-expansion', 'sentence-vs-fragment']);
  });

  it('planSession lists reviews then the frontier activity', () => {
    let p = freshProfile();
    p = withPhase(p, 'sentence-vs-fragment', { phase: 'mastered', reviewDueAt: T0 - 1 });
    const plan = planSession(p, T0);
    expect(plan[0]?.kind).toBe('review');
    expect(plan[1]).toEqual({ skillId: 'sentence-unscramble', kind: 'worked' });
  });
});

describe('review flow through submitAttempt', () => {
  it('a due review answered correctly reschedules further out', () => {
    let p = freshProfile();
    p = withPhase(p, 'because-but-so', {
      phase: 'mastered',
      reviewLevel: 0,
      reviewDueAt: T0 - 1,
      masteredAt: T0 - DAY,
    });
    const { profile: p2, sessionId } = startSession(p, T0);
    const item = independentItem('The garden was full of weeds', 'so');
    const { profile: p3 } = submitAttempt(p2, {
      item,
      activity: 'review',
      sessionId,
      answer: 'The garden was full of weeds so we cleaned it up together.',
      now: T0,
    });
    expect(p3.skills['because-but-so'].reviewLevel).toBe(1);
    expect(p3.skills['because-but-so'].reviewDueAt).toBe(T0 + 3 * DAY);
    expect(dueReviews(p3, T0)).toHaveLength(0);
  });
});

describe('selectItem', () => {
  it('prefers the profile band and falls back to neighbors', () => {
    expect(bandFallback('5-6')).toEqual(['5-6', '3-4', '7-8']);
    const p = freshProfile(8); // band 7-8
    const items = [
      independentItem('Stem one here', 'so', '3-4'),
      independentItem('Stem two here', 'so', '5-6'),
    ];
    const chosen = selectItem(items, p, { skillId: 'because-but-so', kind: 'independent' });
    expect(chosen?.band).toBe('5-6'); // nearest available to 7-8
  });

  it('prefers never-attempted items, then least-recently used', () => {
    let p = freshProfile();
    const a = independentItem('Stem aaa here', 'so');
    const b = independentItem('Stem bbb here', 'so');
    p = withPhase(p, 'because-but-so', { phase: 'independent' });
    const { profile: p2, sessionId } = startSession(p, T0);
    const used = submitAttempt(p2, {
      item: a,
      activity: 'independent',
      sessionId,
      answer: 'Stem aaa here so it works fine.',
      now: T0,
    }).profile;
    const chosen = selectItem([a, b], used, { skillId: 'because-but-so', kind: 'independent' });
    expect(chosen?.id).toBe(b.id);
  });

  it('reviews reuse independent items; returns null when nothing matches', () => {
    const p = freshProfile();
    const item = independentItem();
    expect(selectItem([item], p, { skillId: 'because-but-so', kind: 'review' })?.id).toBe(item.id);
    expect(selectItem([item], p, { skillId: 'summary', kind: 'review' })).toBeNull();
  });
});
