/**
 * The skill graph: an explicit, evidence-based progression from sentence-level
 * work up through paragraphs to multi-paragraph composition and summaries.
 *
 * The graph is a DAG. `order` gives the canonical teaching sequence used by
 * placement and by the scheduler when several skills are unlocked at once;
 * it strictly increases along every prerequisite edge (verified by tests).
 */

import type { SkillDef, SkillId } from './types.js';

export const SKILLS: readonly SkillDef[] = [
  // --- Sentence level ---
  {
    id: 'sentence-vs-fragment',
    title: 'Sentence or fragment?',
    description: 'Tell complete sentences apart from fragments.',
    prereqs: [],
    order: 0,
    placementEligible: true,
  },
  {
    id: 'sentence-unscramble',
    title: 'Unscramble sentences',
    description: 'Put scrambled words in order to make a sentence.',
    prereqs: ['sentence-vs-fragment'],
    order: 1,
    placementEligible: true,
  },
  {
    id: 'kernel-expansion',
    title: 'Grow a sentence',
    description: 'Expand a short sentence by answering who, what, when, where, why, and how.',
    prereqs: ['sentence-vs-fragment'],
    order: 2,
    placementEligible: true,
  },
  {
    id: 'because-but-so',
    title: 'Because, but, so',
    description: 'Finish a sentence three ways: with because, but, and so.',
    prereqs: ['sentence-vs-fragment'],
    order: 3,
    placementEligible: true,
  },
  {
    id: 'subordinating-openers',
    title: 'Sentence starters',
    description: 'Start sentences with words like although, since, when, and if.',
    prereqs: ['because-but-so'],
    order: 4,
    placementEligible: true,
  },
  {
    id: 'appositives',
    title: 'Appositives',
    description: 'Add a noun phrase that renames something, set off with commas.',
    prereqs: ['kernel-expansion'],
    order: 5,
    placementEligible: true,
  },
  {
    id: 'sentence-combining',
    title: 'Combine sentences',
    description: 'Join short, choppy sentences into one strong sentence.',
    prereqs: ['kernel-expansion', 'because-but-so', 'subordinating-openers', 'appositives'],
    order: 6,
    placementEligible: true,
  },
  // --- Paragraph level ---
  {
    id: 'keyword-notes',
    title: 'Key-word notes',
    description: 'Pull the key words out of a passage — notes, not sentences.',
    prereqs: ['sentence-combining'],
    order: 7,
    placementEligible: true,
  },
  {
    id: 'topic-sentences',
    title: 'Topic sentences',
    description: 'Write a sentence that tells what a paragraph will be about.',
    prereqs: ['keyword-notes'],
    order: 8,
    placementEligible: true,
  },
  {
    id: 'paragraph-outline',
    title: 'Paragraph outlines',
    description: 'Plan a paragraph: topic sentence, details in note form, concluding sentence.',
    prereqs: ['topic-sentences', 'keyword-notes'],
    order: 9,
    placementEligible: true,
  },
  {
    id: 'transitions',
    title: 'Transitions',
    description: 'Connect ideas with words like first, however, and as a result.',
    prereqs: ['paragraph-outline'],
    order: 10,
    placementEligible: true,
  },
  {
    id: 'draft-from-outline',
    title: 'Draft from an outline',
    description: 'Turn a finished outline into a full paragraph.',
    prereqs: ['paragraph-outline', 'transitions'],
    order: 11,
    placementEligible: false,
  },
  {
    id: 'revision',
    title: 'Revision',
    description: 'Make a draft better: clearer sentences, stronger words, smoother flow.',
    prereqs: ['draft-from-outline'],
    order: 12,
    placementEligible: true,
  },
  // --- Composition level ---
  {
    id: 'multi-paragraph-outline',
    title: 'Multi-paragraph outlines',
    description: 'Plan a whole composition with several paragraphs.',
    prereqs: ['draft-from-outline'],
    order: 13,
    placementEligible: true,
  },
  {
    id: 'summary',
    title: 'Summaries',
    description: 'Shrink a passage down to its most important ideas.',
    prereqs: ['keyword-notes', 'draft-from-outline'],
    order: 14,
    placementEligible: true,
  },
];

const byId = new Map<SkillId, SkillDef>(SKILLS.map((s) => [s.id, s]));

export function getSkill(id: SkillId): SkillDef {
  const def = byId.get(id);
  if (!def) throw new Error(`Unknown skill: ${id}`);
  return def;
}

export const SKILL_IDS: readonly SkillId[] = SKILLS.map((s) => s.id);

/** Skills sorted by canonical teaching order. */
export const SKILLS_IN_ORDER: readonly SkillDef[] = [...SKILLS].sort((a, b) => a.order - b.order);

/** Placement ladder: placement-eligible skills in teaching order. */
export const PLACEMENT_LADDER: readonly SkillId[] = SKILLS_IN_ORDER.filter(
  (s) => s.placementEligible,
).map((s) => s.id);

/**
 * All prerequisites of a skill, transitively (not including the skill).
 */
export function transitivePrereqs(id: SkillId): Set<SkillId> {
  const out = new Set<SkillId>();
  const walk = (sid: SkillId) => {
    for (const p of getSkill(sid).prereqs) {
      if (!out.has(p)) {
        out.add(p);
        walk(p);
      }
    }
  };
  walk(id);
  return out;
}
