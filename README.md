# writebrain

A local-first webapp that teaches writing to kids in grades 3–8 using
evidence-based **explicit writing instruction**: worked examples with
self-explanation prompts → faded completion problems → independent practice,
with mastery gating, spaced review, and adaptive placement.

**Status: vertical slice.** The pedagogy engine is complete and fully
unit-tested; one exercise type — *because/but/so sentence completions* — runs
end-to-end in the app. The remaining exercise types are specified in the
skill graph but intentionally unbuilt, pending design review.

## Principles

- **Local-first, no server.** Static-deployable SPA. No accounts, no
  telemetry. All data lives in IndexedDB; profiles export/import as versioned
  JSON so kids can switch browsers.
- **Only deterministic grading moves mastery.** Structural-heuristic graders
  (kernel preserved, exact target conjunction, terminal punctuation, …) drive
  the mastery machine. Self-check rubrics, the adult review queue, and
  opt-in LLM grading are *advisory*: feedback only — though an adult can
  retroactively override any verdict, which recomputes mastery from the
  attempt log.
- **Adults are optional.** PIN-gated settings, review queue, dashboard, and
  pack import exist, but everything degrades gracefully without them.
- **Original content only.** All exercise content is original and lives in
  strictly validated, content-only JSON packs. A built-in prompt generator
  lets an adult produce new packs with their own LLM account; imports are
  validated and adult-approved before a kid sees them.

## Repository layout

```
packages/engine   Pure pedagogy engine. No UI, no I/O, no globals, zero deps.
                  113+ unit tests (vitest).
  src/skills.ts        Skill graph (15 skills, DAG with canonical order)
  src/mastery.ts       Mastery state machine (fold over per-skill events)
  src/scheduler.ts     Review-first scheduling, frontier selection, item pick
  src/placement.ts     Adaptive placement (recognition-only, conservative)
  src/grading/         Pluggable grader chains per exercise type
  src/packs/           Pack validator + LLM prompt generator
  src/exportImport.ts  Versioned profile export/import
apps/web          Vite + React SPA (vertical slice UI)
  src/db.ts            IndexedDB persistence (idb)
  src/content/         Built-in content pack (validated in CI by engine tests)
  src/views/           Profiles / Home / Session / Adult screens
```

## The pedagogy engine

**Skill progression** (sentence → paragraph → composition): sentence vs.
fragment, unscrambling, kernel expansion (who/what/when/where/why/how),
because/but/so completions, subordinating-conjunction openers, appositives,
sentence combining, key-word notes, topic sentences, paragraph outlines,
transitions, drafting from outlines, revision, multi-paragraph outlines,
summaries.

**Mastery per skill**: 2 worked examples (each with embedded self-explanation
questions) → 3 consecutive correct faded completions → independent practice.
Mastery requires **4 of the last 5 independent attempts correct across at
least 2 sessions**. Three consecutive independent misses re-show a worked
example. All thresholds live in `MasteryConfig`.

**Spaced review**: mastered skills are reviewed at expanding intervals
(**1/3/7/21/60 days**). A failed review drops one interval level; repeated
failure at the bottom level demotes the skill to full re-teaching. **Reviews
always take priority over new material.**

**Placement**: new profiles take a short adaptive test (recognition items
only), a binary search over the skill ladder seeded by grade. Crediting a
skill requires a perfect probe; running out of item budget rounds *down*.
Skills below placement are **provisionally mastered** and confirmed by
immediate short-interval reviews; any failed confirmation demotes to full
teaching. (The placement *UI* ships after design review; the slice
quick-starts new profiles at because/but/so via the same `applyPlacement`
path, so confirmation reviews are exercised for real.)

**Bands vs. skills**: content difficulty band (3–4 / 5–6 / 7–8) is an
independent axis from skill position — an 8th grader practicing basic skills
gets 8th-grade-appropriate content, with fallback to the nearest band when a
band has no items.

**Misspelling tolerance**: graders forgive small typos (edit distance scaled
by word length) everywhere *except* the target construct — writing "becuase"
in a because-exercise is wrong, writing "layte" in the kernel is fine.

## Running it

```bash
npm install
npm test               # engine unit tests (vitest)
npm run typecheck      # engine + web
npm run dev            # vite dev server
npm run build          # static build → apps/web/dist (deploy anywhere)
```

## Content packs

Packs are content-only JSON (`packFormatVersion: 1`): no HTML, no URLs,
bounded strings, strict per-exercise-type schemas, precise validation errors.
See `apps/web/src/content/builtin-pack.json` for the shipped pack and
`packages/engine/src/packs/promptgen.ts` for the prompt an adult pastes into
their own LLM account to generate new packs (topics + band + counts + gold
examples + validation rules). Imported packs are hidden from kids until an
adult approves them.
