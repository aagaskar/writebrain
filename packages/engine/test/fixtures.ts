/** Shared test fixtures. */

import type {
  Conjunction,
  ExerciseItem,
  Profile,
} from '../src/index.js';
import { createProfile } from '../src/index.js';

export const T0 = 1_750_000_000_000; // fixed epoch base for tests
export const DAY = 24 * 60 * 60 * 1000;

let itemCounter = 0;

export function workedItem(
  stem = 'The cat hid under the porch',
  conjunction: Conjunction = 'because',
  band: ExerciseItem['band'] = '3-4',
): ExerciseItem {
  itemCounter += 1;
  return {
    id: `w-${itemCounter}`,
    skillId: 'because-but-so',
    type: 'because-but-so',
    band,
    phase: 'worked',
    data: {
      kind: 'because-but-so',
      phase: 'worked',
      stem,
      conjunction,
      steps: [
        { text: `Read the sentence part: "${stem}".` },
        {
          text: `"${conjunction}" adds more to the idea.`,
          selfExplanation: {
            prompt: `What does "${conjunction}" add to a sentence?`,
            choices: ['A reason', 'A color', 'A name'],
            correctIndex: 0,
            explanation: 'It connects the first idea to a new one.',
          },
        },
      ],
      exemplar: `${stem} ${conjunction} it heard thunder.`,
    },
  };
}

export function fadedItem(
  stem = 'The bus was late',
  conjunction: Conjunction = 'because',
  band: ExerciseItem['band'] = '3-4',
): ExerciseItem {
  itemCounter += 1;
  return {
    id: `f-${itemCounter}`,
    skillId: 'because-but-so',
    type: 'because-but-so',
    band,
    phase: 'faded',
    data: {
      kind: 'because-but-so',
      phase: 'faded',
      stem,
      conjunction,
      hint: 'Why might that happen?',
      starter: `${stem} ${conjunction}`,
      exemplar: `${stem} ${conjunction} the road was icy.`,
    },
  };
}

export function independentItem(
  stem = 'The garden was full of weeds',
  conjunction: Conjunction = 'so',
  band: ExerciseItem['band'] = '3-4',
): ExerciseItem {
  itemCounter += 1;
  return {
    id: `i-${itemCounter}`,
    skillId: 'because-but-so',
    type: 'because-but-so',
    band,
    phase: 'independent',
    data: {
      kind: 'because-but-so',
      phase: 'independent',
      stem,
      conjunction,
      exemplar: `${stem} ${conjunction} we spent Saturday pulling them out.`,
    },
  };
}

export function recognitionItem(band: ExerciseItem['band'] = '3-4'): ExerciseItem {
  itemCounter += 1;
  return {
    id: `r-${itemCounter}`,
    skillId: 'because-but-so',
    type: 'because-but-so',
    band,
    phase: 'recognition',
    data: {
      kind: 'because-but-so',
      phase: 'recognition',
      prompt: 'Which ending fits: "We packed umbrellas because …"?',
      choices: ['rain was in the forecast', 'the sun stayed out all day', 'umbrellas are round'],
      correctIndex: 0,
    },
  };
}

export function freshProfile(grade = 4): Profile {
  return createProfile({ id: 'p1', displayName: 'Test Kid', grade, now: T0 });
}
