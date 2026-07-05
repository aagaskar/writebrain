import { describe, expect, it } from 'vitest';
import { generatePackPrompt, validatePack, PACK_FORMAT_VERSION } from '../src/index.js';

function goodPack(): Record<string, unknown> {
  return {
    packFormatVersion: PACK_FORMAT_VERSION,
    id: 'test-pack',
    title: 'Test Pack',
    description: 'A pack for tests.',
    language: 'en',
    source: 'built-in',
    items: [
      {
        id: 'w1',
        skillId: 'because-but-so',
        type: 'because-but-so',
        band: '3-4',
        phase: 'worked',
        data: {
          kind: 'because-but-so',
          phase: 'worked',
          stem: 'The cat hid under the porch',
          conjunction: 'because',
          steps: [
            { text: 'Read the first part.' },
            {
              text: 'Because answers why.',
              selfExplanation: {
                prompt: 'What does because answer?',
                choices: ['Why?', 'Where?'],
                correctIndex: 0,
                explanation: 'Because gives a reason.',
              },
            },
          ],
          exemplar: 'The cat hid under the porch because it heard thunder.',
        },
      },
      {
        id: 'f1',
        skillId: 'because-but-so',
        type: 'because-but-so',
        band: '3-4',
        phase: 'faded',
        data: {
          kind: 'because-but-so',
          phase: 'faded',
          stem: 'The bus was late',
          conjunction: 'so',
          hint: 'What happened as a result?',
          starter: 'The bus was late so',
          exemplar: 'The bus was late so we missed the first bell.',
        },
      },
      {
        id: 'i1',
        skillId: 'because-but-so',
        type: 'because-but-so',
        band: '5-6',
        phase: 'independent',
        data: {
          kind: 'because-but-so',
          phase: 'independent',
          stem: 'The recipe called for three eggs',
          conjunction: 'but',
          exemplar: 'The recipe called for three eggs, but only one was left.',
        },
      },
      {
        id: 'r1',
        skillId: 'sentence-vs-fragment',
        type: 'sentence-vs-fragment',
        band: '3-4',
        phase: 'recognition',
        data: {
          kind: 'generic-recognition',
          phase: 'recognition',
          prompt: 'Which one is a complete sentence?',
          choices: ['Running down the hall.', 'The bell rang loudly.'],
          correctIndex: 1,
        },
      },
    ],
  };
}

function expectError(pack: unknown, pathPart: string, messagePart?: string) {
  const result = validatePack(pack);
  expect(result.ok).toBe(false);
  const hit = result.errors.find(
    (e) => e.path.includes(pathPart) && (!messagePart || e.message.includes(messagePart)),
  );
  expect(hit, `expected error at ${pathPart} (${messagePart ?? 'any'}); got ${JSON.stringify(result.errors)}`).toBeDefined();
}

describe('validatePack', () => {
  it('accepts a well-formed pack', () => {
    const result = validatePack(goodPack());
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.pack?.items).toHaveLength(4);
  });

  it('rejects non-objects and wrong format versions', () => {
    expect(validatePack('nope').ok).toBe(false);
    expectError({ ...goodPack(), packFormatVersion: 99 }, 'packFormatVersion');
  });

  it('rejects HTML, URLs, and control characters in content', () => {
    const withHtml = goodPack();
    (withHtml.items as any)[1].data.hint = 'Click <b>here</b>';
    expectError(withHtml, 'items[1].data.hint', 'HTML');

    const withUrl = goodPack();
    (withUrl.items as any)[1].data.hint = 'See https://example.com';
    expectError(withUrl, 'items[1].data.hint', 'URL');

    const withCtl = goodPack();
    (withCtl.items as any)[1].data.hint = 'bad\u0007bell';
    expectError(withCtl, 'items[1].data.hint', 'control');
  });

  it('rejects duplicate item ids', () => {
    const dup = goodPack();
    (dup.items as any)[1].id = 'w1';
    expectError(dup, 'items[1].id', 'duplicate');
  });

  it('rejects unknown skills, bands, phases, and types', () => {
    const badSkill = goodPack();
    (badSkill.items as any)[0].skillId = 'made-up';
    expectError(badSkill, 'items[0].skillId', 'unknown skill');

    const badBand = goodPack();
    (badBand.items as any)[0].band = 'K-2';
    expectError(badBand, 'items[0].band');

    const badPhase = goodPack();
    (badPhase.items as any)[0].phase = 'osmosis';
    expectError(badPhase, 'items[0].phase');

    const badType = goodPack();
    (badType.items as any)[0].type = 'mad-libs';
    expectError(badType, 'items[0].type', 'unknown exercise type');
  });

  it('rejects unexpected fields (typo safety)', () => {
    const typo = goodPack();
    (typo.items as any)[2].data.stemm = 'oops';
    expectError(typo, 'items[2].data.stemm', 'unexpected');
  });

  it('rejects bad conjunctions and out-of-range correctIndex', () => {
    const badConj = goodPack();
    (badConj.items as any)[1].data.conjunction = 'although';
    expectError(badConj, 'items[1].data.conjunction');

    const badIdx = goodPack();
    (badIdx.items as any)[3].data.correctIndex = 5;
    expectError(badIdx, 'items[3].data.correctIndex');
  });

  it('requires worked examples to embed at least one self-explanation prompt', () => {
    const noSe = goodPack();
    (noSe.items as any)[0].data.steps = [{ text: 'Just read it.' }];
    expectError(noSe, 'items[0].data.steps', 'self-explanation');
  });

  it('requires data.phase to match the item phase', () => {
    const mismatch = goodPack();
    (mismatch.items as any)[2].data.phase = 'faded';
    expectError(mismatch, 'items[2].data.phase', 'match');
  });

  it('rejects overlong strings and empty item lists', () => {
    const long = goodPack();
    (long.items as any)[2].data.stem = 'x'.repeat(700);
    expectError(long, 'items[2].data.stem', 'too long');

    const empty = { ...goodPack(), items: [] };
    expectError(empty, 'pack.items');
  });

  it('restricts not-yet-implemented exercise types to recognition items', () => {
    const bad = goodPack();
    (bad.items as any)[3].phase = 'independent';
    const result = validatePack(bad);
    expect(result.ok).toBe(false);
  });
});

describe('generatePackPrompt', () => {
  it('embeds topics, band, counts, schema, and parseable gold examples', () => {
    const prompt = generatePackPrompt({
      topics: ['dinosaurs', 'robotics'],
      band: '7-8',
      counts: { independent: 12 },
    });
    expect(prompt).toContain('dinosaurs, robotics');
    expect(prompt).toContain('grades 7-8');
    expect(prompt).toContain('12 items with phase "independent"');
    expect(prompt).toContain('"packFormatVersion": 1');
    expect(prompt).toContain('ORIGINAL');
    // every embedded gold example must itself be valid JSON
    const jsonBlocks = prompt.match(/\{\n {2}"id": "bbs-[\s\S]*?\n\}/g) ?? [];
    expect(jsonBlocks.length).toBe(4);
    for (const block of jsonBlocks) {
      expect(() => JSON.parse(block)).not.toThrow();
    }
  });

  it('gold examples validate as pack items', () => {
    const prompt = generatePackPrompt({ topics: ['space'], band: '5-6' });
    const jsonBlocks = prompt.match(/\{\n {2}"id": "bbs-[\s\S]*?\n\}/g) ?? [];
    const items = jsonBlocks.map((b) => JSON.parse(b));
    const pack = {
      packFormatVersion: 1,
      id: 'gold-check',
      title: 'Gold Check',
      description: 'Validates the gold examples embedded in the prompt.',
      language: 'en',
      source: 'test',
      items,
    };
    const result = validatePack(pack);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('falls back to default topics when none provided', () => {
    const prompt = generatePackPrompt({ topics: [], band: '3-4' });
    expect(prompt).toContain('everyday school and family life');
  });
});
