/**
 * Generates the prompt an adult pastes into their own LLM account to create
 * a new content pack. The prompt embeds the JSON schema, gold examples,
 * validation rules, and the adult's chosen topics. Whatever comes back is
 * still strictly validated (validator.ts) and adult-reviewed on import —
 * the prompt is a convenience, not a trust boundary.
 */

import type { Band, Conjunction } from '../types.js';

export interface PackPromptOptions {
  /** Topics the adult wants the content to draw on, e.g. ["soccer", "space"]. */
  topics: string[];
  /** Difficulty band to write for. */
  band: Band;
  /** How many items of each phase to request. */
  counts?: { worked?: number; faded?: number; independent?: number; recognition?: number };
  /** Pack title the adult wants. */
  title?: string;
}

const GOLD_WORKED = {
  id: 'bbs-w-example-1',
  skillId: 'because-but-so',
  type: 'because-but-so',
  band: '5-6',
  phase: 'worked',
  data: {
    kind: 'because-but-so',
    phase: 'worked',
    stem: 'The hikers turned back early',
    conjunction: 'because' satisfies Conjunction,
    steps: [
      {
        text: 'Read the sentence part: “The hikers turned back early”. It tells us something happened, but not why.',
      },
      {
        text: '“Because” answers the question WHY. So we ask: why would hikers turn back early?',
        selfExplanation: {
          prompt: 'What question does “because” answer?',
          choices: ['Why?', 'When?', 'Where?'],
          correctIndex: 0,
          explanation: '“Because” gives a reason — it answers WHY something happened.',
        },
      },
      {
        text: 'We pick a reason that makes sense: a storm. Full sentence: “The hikers turned back early because a storm was moving over the ridge.”',
        selfExplanation: {
          prompt: 'Why does “…because a storm was moving over the ridge” work here?',
          choices: [
            'It gives a reason for turning back',
            'It tells what happened next',
            'It repeats the first part',
          ],
          correctIndex: 0,
          explanation: 'The part after “because” must give the reason the first part happened.',
        },
      },
    ],
    exemplar: 'The hikers turned back early because a storm was moving over the ridge.',
  },
};

const GOLD_FADED = {
  id: 'bbs-f-example-1',
  skillId: 'because-but-so',
  type: 'because-but-so',
  band: '5-6',
  phase: 'faded',
  data: {
    kind: 'because-but-so',
    phase: 'faded',
    stem: 'The library stayed open late',
    conjunction: 'so',
    hint: '“So” tells what happened as a result. What could happen because the library stayed open late?',
    starter: 'The library stayed open late so',
    exemplar: 'The library stayed open late so students could finish their projects.',
  },
};

const GOLD_INDEPENDENT = {
  id: 'bbs-i-example-1',
  skillId: 'because-but-so',
  type: 'because-but-so',
  band: '5-6',
  phase: 'independent',
  data: {
    kind: 'because-but-so',
    phase: 'independent',
    stem: 'The recipe called for three eggs',
    conjunction: 'but',
    exemplar: 'The recipe called for three eggs, but there was only one left in the carton.',
  },
};

const GOLD_RECOGNITION = {
  id: 'bbs-r-example-1',
  skillId: 'because-but-so',
  type: 'because-but-so',
  band: '5-6',
  phase: 'recognition',
  data: {
    kind: 'because-but-so',
    phase: 'recognition',
    prompt: 'Which ending best completes: “The team practiced every morning because …”?',
    choices: [
      'the championship was only two weeks away',
      'they lost the game on Saturday anyway',
      'practice makes perfect is a common saying',
    ],
    correctIndex: 0,
  },
};

export function generatePackPrompt(options: PackPromptOptions): string {
  const counts = {
    worked: options.counts?.worked ?? 2,
    faded: options.counts?.faded ?? 4,
    independent: options.counts?.independent ?? 8,
    recognition: options.counts?.recognition ?? 4,
  };
  const topics = options.topics.filter((t) => t.trim().length > 0);
  const topicLine = topics.length > 0 ? topics.join(', ') : 'everyday school and family life';
  const title = options.title ?? `Custom pack: ${topicLine}`;

  return `You are writing practice content for a writing tutor app used by kids. Follow every rule exactly and output ONLY a single JSON object — no prose before or after, no markdown code fences.

## What to write

Create original "because/but/so" sentence-completion exercises. In this exercise a kid sees a sentence kernel (the "stem") and must extend it with a target conjunction:
- "because" — the added part gives a REASON (answers why)
- "but" — the added part gives a CONTRAST or unexpected twist
- "so" — the added part gives a RESULT or consequence

Difficulty band: grades ${options.band}. Choose vocabulary, sentence length, and topic sophistication appropriate for that band. Topics to draw on: ${topicLine}.

Content rules (violations will cause the pack to be rejected):
1. All content must be ORIGINAL. Do not copy, adapt, or reference any published curriculum, textbook, or trademarked program.
2. Kid-appropriate: no violence, romance, brands, politics, religion, or scary content.
3. Plain text only: no HTML, no markdown, no URLs, no emoji.
4. Every stem must be a complete independent clause WITHOUT terminal punctuation (e.g. "The bus left two minutes early" — no period).
5. Every "exemplar" must be a full correct sentence: the stem, then the conjunction, then a completion of at least two words, ending with a period.
6. Stems must work naturally with their assigned conjunction.
7. Strings must be under 500 characters.

## How many items

- ${counts.worked} items with phase "worked" (fully worked examples, narrated in numbered steps, each with at least one embedded self-explanation question)
- ${counts.faded} items with phase "faded" (kid completes with a hint and a sentence starter)
- ${counts.independent} items with phase "independent" (stem + conjunction only). Mix all three conjunctions roughly evenly; where possible reuse a stem across two conjunctions ONLY if both feel natural.
- ${counts.recognition} items with phase "recognition" (multiple choice: pick the completion that fits the conjunction; exactly one clearly best answer, 3 choices)

## JSON schema

The output object:
{
  "packFormatVersion": 1,
  "id": "<kebab-case-unique-id>",
  "title": ${JSON.stringify(title)},
  "description": "<one sentence describing the pack>",
  "language": "en",
  "source": "generated-by-adult-llm",
  "items": [ <item>, ... ]
}

Every item: { "id": "<unique kebab-case>", "skillId": "because-but-so", "type": "because-but-so", "band": ${JSON.stringify(options.band)}, "phase": "<worked|faded|independent|recognition>", "data": { ... } }

The "data" object per phase (field names must match exactly; no extra fields):
- worked: { "kind": "because-but-so", "phase": "worked", "stem", "conjunction", "steps": [{ "text", "selfExplanation"?: { "prompt", "choices": [..], "correctIndex", "explanation" } }], "exemplar" }
- faded: { "kind": "because-but-so", "phase": "faded", "stem", "conjunction", "hint", "starter"?, "exemplar" }
- independent: { "kind": "because-but-so", "phase": "independent", "stem", "conjunction", "exemplar" }
- recognition: { "kind": "because-but-so", "phase": "recognition", "prompt", "choices": [..], "correctIndex" }

## Gold examples (match this quality and format)

Worked example item:
${JSON.stringify(GOLD_WORKED, null, 2)}

Faded item:
${JSON.stringify(GOLD_FADED, null, 2)}

Independent item:
${JSON.stringify(GOLD_INDEPENDENT, null, 2)}

Recognition item:
${JSON.stringify(GOLD_RECOGNITION, null, 2)}

Now produce the JSON object. Remember: output the JSON object only.`;
}
