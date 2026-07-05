import { describe, expect, it } from 'vitest';
import {
  adultQueueGrader,
  becauseButSoStructuralGrader,
  gradeBecauseButSoSentence,
  gradersForItem,
  recognitionGrader,
  runGraderChain,
  selfCheckGrader,
  workedExampleGrader,
  type ProfileSettings,
} from '../src/index.js';
import { fadedItem, independentItem, recognitionItem, workedItem } from './fixtures.js';

const STEM = 'The soccer game was canceled';

function grade(text: string, conjunction: 'because' | 'but' | 'so' = 'because') {
  return gradeBecauseButSoSentence(STEM, conjunction, text);
}

function checkById(result: ReturnType<typeof grade>, id: string) {
  return result.checks.find((c) => c.id === id);
}

describe('gradeBecauseButSoSentence', () => {
  it('accepts a fully correct sentence', () => {
    const r = grade('The soccer game was canceled because the field was flooded.');
    expect(r.verdict).toBe('correct');
    expect(r.checks.every((c) => c.passed)).toBe(true);
  });

  it('rejects an empty answer with guidance', () => {
    const r = grade('   ');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'not-empty')?.passed).toBe(false);
  });

  it('fails kernel-preserved when the stem was changed', () => {
    const r = grade('Our game got canceled because the field was flooded.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'kernel-preserved')?.passed).toBe(false);
    expect(checkById(r, 'kernel-preserved')?.message).toContain(STEM);
  });

  it('tolerates a minor misspelling inside the kernel', () => {
    const r = grade('The soccer game was cancelled because the field was flooded.');
    expect(checkById(r, 'kernel-preserved')?.passed).toBe(true);
    expect(r.verdict).toBe('correct');
  });

  it('does NOT tolerate a misspelled target conjunction', () => {
    const r = grade('The soccer game was canceled becuase the field was flooded.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'target-conjunction')?.passed).toBe(false);
  });

  it('requires the conjunction directly after the kernel', () => {
    const r = grade('The soccer game was canceled today because of rain.');
    expect(checkById(r, 'target-conjunction')?.passed).toBe(false);
  });

  it('requires the assigned conjunction, not a different one', () => {
    const r = grade('The soccer game was canceled so we went home.', 'because');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'target-conjunction')?.passed).toBe(false);
  });

  it('requires a completion of at least two words', () => {
    const r = grade('The soccer game was canceled because rain.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'completion-present')?.passed).toBe(false);
  });

  it('rejects a completion that just restates the stem', () => {
    const r = grade('The soccer game was canceled because the soccer game was canceled.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'completion-new-idea')?.passed).toBe(false);
  });

  it('rejects keyboard mash in the completion', () => {
    for (const bad of [
      'The soccer game was canceled because asdf jkl qwerty.',
      'The soccer game was canceled because zzzzz happened today.',
      'The soccer game was canceled because 123 456 789.',
      'The soccer game was canceled because thngs wnt bdly wrng.',
    ]) {
      const r = grade(bad);
      expect(r.verdict, bad).toBe('incorrect');
      expect(checkById(r, 'real-words')?.passed, bad).toBe(false);
    }
  });

  it('still tolerates ordinary misspellings in the completion', () => {
    const r = grade('The soccer game was canceled because the wether got teribble.');
    expect(checkById(r, 'real-words')?.passed).toBe(true);
    expect(r.verdict).toBe('correct');
  });

  it('rejects the same word repeated over and over', () => {
    const r = grade('The soccer game was canceled because rain rain rain fell.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'no-repeats')?.passed).toBe(false);
    // twice in a row stays legal ("had had", "very very")
    const ok = grade('The soccer game was canceled because it rained very very hard.');
    expect(checkById(ok, 'no-repeats')?.passed).toBe(true);
  });

  it('rejects single-letter padding as a completion', () => {
    const r = grade('The soccer game was canceled because a b c d.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'completion-substance')?.passed).toBe(false);
  });

  it('requires one sentence, not several', () => {
    const r = grade('The soccer game was canceled because of rain. It was sad. Very sad.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'one-sentence')?.passed).toBe(false);
  });

  it('does not mistake title abbreviations for sentence breaks', () => {
    const r = grade('The soccer game was canceled because Mr. Ortega found a hole in the net.');
    expect(checkById(r, 'one-sentence')?.passed).toBe(true);
    expect(r.verdict).toBe('correct');
  });

  it('rejects all-caps shouting', () => {
    const r = grade('The soccer game was canceled because IT RAINED REALLY HARD TODAY.');
    expect(r.verdict).toBe('incorrect');
    expect(checkById(r, 'no-shouting')?.passed).toBe(false);
    // normal capitalization with a proper noun is fine
    const ok = grade('The soccer game was canceled because Hurricane Ida hit the coast.');
    expect(checkById(ok, 'no-shouting')?.passed).toBe(true);
  });

  it('requires a capital letter and terminal punctuation', () => {
    const lower = gradeBecauseButSoSentence(
      'the soccer game was canceled',
      'because',
      'the soccer game was canceled because it rained hard',
    );
    expect(lower.verdict).toBe('incorrect');
    expect(checkById(lower, 'capitalized')?.passed).toBe(false);
    expect(checkById(lower, 'terminal-punctuation')?.passed).toBe(false);
  });

  it('accepts but/so sentences with or without the comma, adding an advisory hint when missing', () => {
    const withComma = grade('The soccer game was canceled, but the team practiced anyway.', 'but');
    expect(withComma.verdict).toBe('correct');
    expect(checkById(withComma, 'comma-hint')).toBeUndefined();

    const withoutComma = grade('The soccer game was canceled but the team practiced anyway.', 'but');
    expect(withoutComma.verdict).toBe('correct');
    const hint = checkById(withoutComma, 'comma-hint');
    expect(hint?.passed).toBe(true); // advisory: never a failure
    expect(hint?.message).toContain('comma');
  });

  it('never adds a comma hint for because', () => {
    const r = grade('The soccer game was canceled because it rained all night.');
    expect(checkById(r, 'comma-hint')).toBeUndefined();
  });
});

describe('becauseButSoStructuralGrader item handling', () => {
  it('grades faded and independent items and accepts {text} payloads', () => {
    const item = fadedItem('The bus was late', 'because');
    const r = becauseButSoStructuralGrader.grade(item, {
      text: 'The bus was late because the road was closed.',
    });
    expect(r.verdict).toBe('correct');
  });

  it('returns unknown for non-text payloads and wrong item kinds', () => {
    expect(becauseButSoStructuralGrader.grade(fadedItem(), 42).verdict).toBe('unknown');
    expect(becauseButSoStructuralGrader.grade(recognitionItem(), 'text').verdict).toBe('unknown');
  });
});

describe('recognition + worked graders', () => {
  it('grades multiple choice deterministically', () => {
    const item = recognitionItem();
    expect(recognitionGrader.grade(item, 0).verdict).toBe('correct');
    const wrong = recognitionGrader.grade(item, 2);
    expect(wrong.verdict).toBe('incorrect');
    expect(wrong.checks[0]?.message).toContain('rain was in the forecast');
  });

  it('grades worked-example self-explanations', () => {
    const item = workedItem();
    expect(workedExampleGrader.grade(item, { selfExplanationChoices: [0] }).verdict).toBe('correct');
    expect(workedExampleGrader.grade(item, { selfExplanationChoices: [1] }).verdict).toBe('incorrect');
    expect(workedExampleGrader.grade(item, 'nope').verdict).toBe('unknown');
  });
});

describe('grader chain', () => {
  const settings: ProfileSettings = { band: '3-4', llmGradingEnabled: false, adultReviewEnabled: true };

  it('mastery verdict comes from the first mastery-capable grader with a definite verdict', () => {
    const item = independentItem('The garden was full of weeds', 'so');
    const chain = gradersForItem(item, settings);
    const { grades, masteryVerdict } = runGraderChain(
      chain,
      item,
      'The garden was full of weeds so we pulled them all afternoon.',
    );
    expect(masteryVerdict).toBe('correct');
    expect(grades.map((g) => g.graderId)).toEqual([
      'because-but-so-structural',
      'self-check-rubric',
      'adult-review-queue',
    ]);
  });

  it('advisory graders can never set the mastery verdict', () => {
    expect(selfCheckGrader.canDriveMastery).toBe(false);
    expect(adultQueueGrader.canDriveMastery).toBe(false);
    const item = independentItem();
    const { masteryVerdict } = runGraderChain([selfCheckGrader, adultQueueGrader], item, {
      text: 'anything',
      selfCheck: [true, true, true],
    });
    expect(masteryVerdict).toBe('unknown');
  });

  it('adult queue grader flags only free-response phases', () => {
    const flagged = adultQueueGrader.grade(independentItem(), 'x');
    expect(flagged.checks[0]?.passed).toBe(true);
    const notFlagged = adultQueueGrader.grade(recognitionItem(), 0);
    expect(notFlagged.checks[0]?.passed).toBe(false);
  });

  it('recognition items use only the deterministic choice grader', () => {
    const chain = gradersForItem(recognitionItem(), settings);
    expect(chain.map((g) => g.id)).toEqual(['recognition-choice']);
  });

  it('adult queue grader is omitted when adult review is disabled', () => {
    const chain = gradersForItem(independentItem(), { ...settings, adultReviewEnabled: false });
    expect(chain.map((g) => g.id)).toEqual(['because-but-so-structural', 'self-check-rubric']);
  });
});
