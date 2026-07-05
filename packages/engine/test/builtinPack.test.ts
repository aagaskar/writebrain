import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { gradeBecauseButSoSentence, validatePack, type ContentPack } from '../src/index.js';

const packPath = fileURLToPath(
  new URL('../../../apps/web/src/content/builtin-pack.json', import.meta.url),
);

describe('shipped built-in pack', () => {
  const raw = JSON.parse(readFileSync(packPath, 'utf8')) as unknown;

  it('passes strict validation', () => {
    const result = validatePack(raw);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('covers all bands for the because-but-so vertical slice', () => {
    const pack = raw as ContentPack;
    for (const band of ['3-4', '5-6', '7-8'] as const) {
      for (const phase of ['worked', 'faded', 'independent', 'recognition'] as const) {
        const n = pack.items.filter(
          (i) => i.skillId === 'because-but-so' && i.band === band && i.phase === phase,
        ).length;
        expect(n, `because-but-so ${band} ${phase}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('has recognition items for every skill the quick-start marks provisional', () => {
    const pack = raw as ContentPack;
    for (const skillId of ['sentence-vs-fragment', 'sentence-unscramble', 'kernel-expansion']) {
      for (const band of ['3-4', '5-6', '7-8'] as const) {
        const n = pack.items.filter(
          (i) => i.skillId === skillId && i.band === band && i.phase === 'recognition',
        ).length;
        expect(n, `${skillId} ${band} recognition`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('every exemplar passes the real structural grader', () => {
    const pack = raw as ContentPack;
    for (const item of pack.items) {
      if (item.data.kind !== 'because-but-so') continue;
      if (item.data.phase === 'recognition') continue;
      const { stem, conjunction, exemplar } = item.data;
      // stems must not carry terminal punctuation; exemplars must
      expect(/[.!?]$/.test(stem.trim()), `stem of ${item.id}`).toBe(false);
      const graded = gradeBecauseButSoSentence(stem, conjunction, exemplar);
      expect(
        graded.verdict,
        `exemplar of ${item.id} failed: ${JSON.stringify(graded.checks.filter((c) => !c.passed))}`,
      ).toBe('correct');
    }
  });
});
