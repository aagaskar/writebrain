import { describe, expect, it } from 'vitest';
import {
  getSkill,
  PLACEMENT_LADDER,
  SKILLS,
  SKILLS_IN_ORDER,
  transitivePrereqs,
} from '../src/index.js';

describe('skill graph', () => {
  it('has unique ids and orders', () => {
    const ids = SKILLS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const orders = SKILLS.map((s) => s.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it('every prerequisite exists', () => {
    for (const s of SKILLS) {
      for (const p of s.prereqs) {
        expect(() => getSkill(p)).not.toThrow();
      }
    }
  });

  it('order strictly increases along every prerequisite edge', () => {
    for (const s of SKILLS) {
      for (const p of s.prereqs) {
        expect(getSkill(p).order).toBeLessThan(s.order);
      }
    }
  });

  it('is acyclic (transitive prereqs never include the skill itself)', () => {
    for (const s of SKILLS) {
      expect(transitivePrereqs(s.id).has(s.id)).toBe(false);
    }
  });

  it('starts with sentence-vs-fragment and ends with summary', () => {
    expect(SKILLS_IN_ORDER[0]?.id).toBe('sentence-vs-fragment');
    expect(SKILLS_IN_ORDER[SKILLS_IN_ORDER.length - 1]?.id).toBe('summary');
  });

  it('placement ladder is placement-eligible skills in teaching order', () => {
    expect(PLACEMENT_LADDER.length).toBeGreaterThan(5);
    for (const id of PLACEMENT_LADDER) {
      expect(getSkill(id).placementEligible).toBe(true);
    }
    const orders = PLACEMENT_LADDER.map((id) => getSkill(id).order);
    expect([...orders].sort((a, b) => a - b)).toEqual(orders);
    // draft-from-outline is intentionally not placement-testable
    expect(PLACEMENT_LADDER).not.toContain('draft-from-outline');
  });
});
