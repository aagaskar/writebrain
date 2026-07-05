/**
 * Core types for the writebrain pedagogy engine.
 *
 * The engine is pure: no I/O, no globals, no Date.now(). Every function that
 * needs the current time takes an explicit `now` (epoch milliseconds).
 * Persistence, UI, and IndexedDB live in the app layer.
 */

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

/** Stable identifiers for every skill in the progression. */
export type SkillId =
  // Sentence level
  | 'sentence-vs-fragment'
  | 'sentence-unscramble'
  | 'kernel-expansion'
  | 'because-but-so'
  | 'subordinating-openers'
  | 'appositives'
  | 'sentence-combining'
  // Paragraph level
  | 'keyword-notes'
  | 'topic-sentences'
  | 'paragraph-outline'
  | 'transitions'
  | 'draft-from-outline'
  | 'revision'
  // Composition level
  | 'multi-paragraph-outline'
  | 'summary';

/** Content difficulty band. Independent of skill position: an 8th grader
 * practicing sentence-vs-fragment gets band '7-8' content. */
export type Band = '3-4' | '5-6' | '7-8';

export const ALL_BANDS: readonly Band[] = ['3-4', '5-6', '7-8'];

export interface SkillDef {
  id: SkillId;
  /** Kid-facing name. */
  title: string;
  /** One-line kid-facing description of what the skill is. */
  description: string;
  /** Prerequisite skills that must be mastered (or provisionally mastered)
   * before this skill unlocks. */
  prereqs: SkillId[];
  /** Canonical position in the teaching progression. Used for placement
   * traversal and for choosing the next skill among unlocked ones.
   * Strictly increasing along every prerequisite edge. */
  order: number;
  /** Whether this skill has recognition-style items suitable for the
   * placement test. */
  placementEligible: boolean;
}

// ---------------------------------------------------------------------------
// Exercise items & packs
// ---------------------------------------------------------------------------

/** Exercise types. The vertical slice implements 'because-but-so'; the
 * others are declared so the skill graph and pack schema are complete. */
export type ExerciseType =
  | 'sentence-vs-fragment'
  | 'sentence-unscramble'
  | 'kernel-expansion'
  | 'because-but-so'
  | 'subordinating-openers'
  | 'appositives'
  | 'sentence-combining'
  | 'keyword-notes'
  | 'topic-sentences'
  | 'paragraph-outline'
  | 'transitions'
  | 'draft-from-outline'
  | 'revision'
  | 'multi-paragraph-outline'
  | 'summary';

/** Instructional phase an item is authored for. */
export type ItemPhase = 'worked' | 'faded' | 'independent' | 'recognition';

/** A multiple-choice self-explanation prompt embedded in a worked example. */
export interface SelfExplanationPrompt {
  prompt: string;
  choices: string[];
  correctIndex: number;
  /** Shown after the kid answers, right or wrong. */
  explanation: string;
}

/** One narrated step of a worked example. */
export interface WorkedStep {
  text: string;
  /** Optional self-explanation prompt shown after this step. */
  selfExplanation?: SelfExplanationPrompt;
}

export type Conjunction = 'because' | 'but' | 'so';

/** Data payloads per exercise type. Only because-but-so is fully specified
 * (vertical slice); other types get payloads when they are built. */
export interface BecauseButSoWorkedData {
  kind: 'because-but-so';
  phase: 'worked';
  stem: string;
  conjunction: Conjunction;
  steps: WorkedStep[];
  exemplar: string;
}

export interface BecauseButSoFadedData {
  kind: 'because-but-so';
  phase: 'faded';
  stem: string;
  conjunction: Conjunction;
  /** Scaffold hint, e.g. the question the completion should answer. */
  hint: string;
  /** Optional sentence frame with a blank, e.g. first word(s) given. */
  starter?: string;
  exemplar: string;
}

export interface BecauseButSoIndependentData {
  kind: 'because-but-so';
  phase: 'independent';
  stem: string;
  conjunction: Conjunction;
  exemplar: string;
}

export interface BecauseButSoRecognitionData {
  kind: 'because-but-so';
  phase: 'recognition';
  prompt: string;
  choices: string[];
  correctIndex: number;
}

export type BecauseButSoData =
  | BecauseButSoWorkedData
  | BecauseButSoFadedData
  | BecauseButSoIndependentData
  | BecauseButSoRecognitionData;

/** Generic recognition item usable for placement for any skill. */
export interface GenericRecognitionData {
  kind: 'generic-recognition';
  phase: 'recognition';
  prompt: string;
  choices: string[];
  correctIndex: number;
}

export type ItemData = BecauseButSoData | GenericRecognitionData;

export interface ExerciseItem {
  id: string;
  skillId: SkillId;
  type: ExerciseType;
  band: Band;
  phase: ItemPhase;
  data: ItemData;
}

export interface ContentPack {
  packFormatVersion: number;
  id: string;
  title: string;
  description: string;
  language: string;
  /** Free-form provenance, e.g. "built-in" or "generated via LLM prompt". */
  source: string;
  items: ExerciseItem[];
}

// ---------------------------------------------------------------------------
// Mastery
// ---------------------------------------------------------------------------

export type MasteryPhase =
  /** Prereqs not yet met. */
  | 'locked'
  /** Unlocked, no work done yet. */
  | 'ready'
  /** Studying worked examples with self-explanation prompts. */
  | 'worked'
  /** Faded completion problems. */
  | 'faded'
  /** Independent practice; mastery window applies. */
  | 'independent'
  /** Placement said probably-known; awaiting confirmation reviews. */
  | 'provisional'
  /** Mastered; in spaced review. */
  | 'mastered';

/** Spaced review intervals in days, indexed by review level. */
export const REVIEW_INTERVALS_DAYS: readonly number[] = [1, 3, 7, 21, 60];

export interface SkillState {
  skillId: SkillId;
  phase: MasteryPhase;
  /** Worked examples completed in the current 'worked' stint. */
  workedCompleted: number;
  /** Consecutive correct faded completions. */
  fadedStreak: number;
  /**
   * Rolling window of the most recent independent attempts (oldest first,
   * max length = config.independentWindow). Only mastery-capable grader
   * verdicts land here.
   */
  independentWindow: { correct: boolean; sessionId: string; attemptId: string }[];
  /** Consecutive incorrect independent attempts (for struggle detection). */
  independentMissStreak: number;
  /** True when struggle triggered a one-off worked example re-show; cleared
   * after the re-shown worked example is completed. */
  reshowWorked: boolean;
  /** Review ladder level: index into REVIEW_INTERVALS_DAYS. */
  reviewLevel: number;
  /** Epoch ms when the next review is due. Null when not in review. */
  reviewDueAt: number | null;
  /** Consecutive failed reviews at the current position (for demotion). */
  reviewMissStreak: number;
  /** Confirmation reviews passed while 'provisional'. */
  confirmationsPassed: number;
  /** Epoch ms of first successful entry into 'mastered', for records. */
  masteredAt: number | null;
}

// ---------------------------------------------------------------------------
// Attempts & grading
// ---------------------------------------------------------------------------

export type Verdict = 'correct' | 'incorrect' | 'unknown';

export interface CheckResult {
  /** Stable id, e.g. 'kernel-preserved', 'target-conjunction'. */
  id: string;
  passed: boolean;
  /** Kid-facing message. Present when the check failed (feedback) and may be
   * present when passed (encouragement). */
  message?: string;
}

export interface GradeResult {
  graderId: string;
  /** Only graders with canDriveMastery=true may move the mastery machine. */
  canDriveMastery: boolean;
  verdict: Verdict;
  checks: CheckResult[];
}

/** What kind of activity the attempt was. Reviews are graded like
 * independent attempts but feed the review ladder instead of the window. */
export type AttemptActivity =
  | 'worked' // completing a worked example (self-explanation answers)
  | 'faded'
  | 'independent'
  | 'review'
  | 'placement';

export interface AttemptRecord {
  id: string;
  skillId: SkillId;
  itemId: string;
  activity: AttemptActivity;
  sessionId: string;
  at: number;
  /** The kid's raw answer (string for free-response, choice index for MC,
   * array of booleans for self-explanation batteries). */
  answer: unknown;
  /** Results from every grader that ran, in chain order. */
  grades: GradeResult[];
  /** The verdict that drove (or would drive) mastery: the first definite
   * verdict from a mastery-capable grader. */
  masteryVerdict: Verdict;
  /** Set when an adult retroactively overrode the verdict. */
  adultOverride?: { verdict: 'correct' | 'incorrect'; at: number; note?: string };
  /** Advisory feedback attached after the fact (e.g. async LLM grading).
   * Never drives mastery. */
  advisory?: GradeResult[];
}

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------

export interface PlacementConfig {
  /** Recognition items asked per probed skill. */
  itemsPerSkill: number;
  /** Correct answers required (out of itemsPerSkill) to credit a skill.
   * Conservative: default requires all correct. */
  passThreshold: number;
  /** Hard cap on total items to keep the test short. */
  maxTotalItems: number;
}

export type PlacementStatus = 'in-progress' | 'complete';

export interface PlacementProbe {
  skillId: SkillId;
  asked: number;
  correct: number;
  /** null while the probe is open. */
  passed: boolean | null;
}

export interface PlacementState {
  status: PlacementStatus;
  /** Ordered placement-eligible skill ids being searched over. */
  ladder: SkillId[];
  /** Binary search bounds: lo..hi are ladder indexes still plausible as the
   * highest passed skill. lo-1 is the highest confirmed pass. */
  lo: number;
  hi: number;
  /** Ladder index currently being probed, or null when finished. */
  probing: number | null;
  probes: PlacementProbe[];
  totalAsked: number;
  /**
   * Result (set when complete): index into `ladder` of the first skill the
   * kid should LEARN; every ladder skill before it is provisionally
   * mastered. 0 means start at the beginning.
   */
  startAtLadderIndex: number | null;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export interface MasteryConfig {
  /** Worked examples to complete before moving to faded practice. */
  workedExamplesToAdvance: number;
  /** Consecutive correct faded completions to advance to independent. */
  fadedStreakToAdvance: number;
  /** Size of the independent rolling window. */
  independentWindow: number;
  /** Correct answers required within the window for mastery. */
  independentRequiredCorrect: number;
  /** Distinct sessions the window must span for mastery. */
  independentMinSessions: number;
  /** Consecutive independent misses that trigger re-showing a worked example. */
  struggleMissStreak: number;
  /** Review intervals in days by level. */
  reviewIntervalsDays: readonly number[];
  /** Consecutive failed reviews at level 0 that demote to re-learning. */
  reviewFailuresToDemoteSkill: number;
  /** Confirmation reviews a provisional skill must pass to become mastered. */
  provisionalConfirmations: number;
  /** Days until the first confirmation review of a provisional skill.
   * 0 = due immediately (next session). */
  provisionalFirstReviewDays: number;
  /** Review level a confirmed-provisional skill starts at. */
  provisionalConfirmedStartLevel: number;
}

export interface ProfileSettings {
  /** Content difficulty band, independent of skill position. */
  band: Band;
  /** Opt-in advisory LLM grading (feedback only, never drives mastery). */
  llmGradingEnabled: boolean;
  /** Adult review queue enabled (never blocks the session). */
  adultReviewEnabled: boolean;
}

export interface AdultQueueEntry {
  attemptId: string;
  skillId: SkillId;
  itemId: string;
  queuedAt: number;
  resolved: boolean;
}

export interface SessionRecord {
  id: string;
  startedAt: number;
}

export interface Profile {
  schemaVersion: number;
  id: string;
  displayName: string;
  /** Kid's grade, 3-8; determines the default band. */
  grade: number;
  settings: ProfileSettings;
  createdAt: number;
  placement: PlacementState | null;
  /** Whether placement finished (or was explicitly skipped). */
  placementDone: boolean;
  /** When placement marked skills provisionally mastered. Part of the event
   * history used to rebuild skill state after adult overrides. */
  provisionalMarks: { skillId: SkillId; at: number }[];
  skills: Record<SkillId, SkillState>;
  attempts: AttemptRecord[];
  adultQueue: AdultQueueEntry[];
  sessions: SessionRecord[];
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

export type PlannedActivityKind = 'review' | 'confirmation-review' | 'worked' | 'faded' | 'independent';

export interface PlannedActivity {
  skillId: SkillId;
  kind: PlannedActivityKind;
}
