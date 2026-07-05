/**
 * The practice session loop. On every step the scheduler decides the single
 * next activity (due reviews first, then the frontier skill), an item is
 * selected from the content pool, and the matching exercise view renders.
 * Every attempt is graded, folded into mastery state, and persisted.
 */

import { useRef, useState } from 'react';
import {
  attachAdvisoryFeedback,
  getSkill,
  nextActivity,
  selectItem,
  startSession,
  submitAttempt,
  type AttemptRecord,
  type ExerciseItem,
  type PlannedActivity,
  type Profile,
} from '@writebrain/engine';
import { saveProfile } from '../db';
import { WorkedExampleView } from './WorkedExampleView';
import { FreeResponseView } from './FreeResponseView';
import { RecognitionView } from './RecognitionView';

interface Props {
  profile: Profile;
  items: ExerciseItem[];
  onProfileChange: (p: Profile) => void;
  onExit: () => void;
}

const ACTIVITY_FOR_KIND = {
  worked: 'worked',
  faded: 'faded',
  independent: 'independent',
  review: 'review',
  'confirmation-review': 'review',
} as const;

const KIND_LABEL: Record<PlannedActivity['kind'], string> = {
  worked: 'Watch how it works',
  faded: 'Your turn, with help',
  independent: 'Your turn',
  review: 'Quick review',
  'confirmation-review': 'Quick check',
};

export function SessionScreen({ profile, items, onProfileChange, onExit }: Props) {
  // One session per visit to this screen.
  const sessionRef = useRef<{ profile: Profile; sessionId: string } | null>(null);
  if (sessionRef.current === null) {
    sessionRef.current = startSession(profile, Date.now());
    void saveProfile(sessionRef.current.profile);
  }
  const sessionId = sessionRef.current.sessionId;

  const [current, setCurrent] = useState<Profile>(sessionRef.current.profile);
  const currentRef = useRef(current);
  currentRef.current = current;
  const [done, setDone] = useState(0);

  // The activity + item are frozen while the kid works on them (submitting
  // an attempt updates the profile, which would otherwise recompute the
  // schedule out from under the feedback screen). handleContinue advances.
  function computeNext(p: Profile): { planned: PlannedActivity; item: ExerciseItem | null } | null {
    const planned = nextActivity(p, Date.now());
    if (planned === null) return null;
    return { planned, item: selectItem(items, p, planned) };
  }
  const [stepState, setStepState] = useState<{
    step: number;
    activity: { planned: PlannedActivity; item: ExerciseItem | null } | null;
  }>(() => ({ step: 0, activity: computeNext(sessionRef.current!.profile) }));
  const planned = stepState.activity?.planned ?? null;
  const item = stepState.activity?.item ?? null;

  function persist(p: Profile) {
    setCurrent(p);
    onProfileChange(p);
    void saveProfile(p);
  }

  function makeSubmit(activityItem: ExerciseItem, kind: PlannedActivity['kind']) {
    return (answer: unknown): AttemptRecord => {
      const { profile: next, attempt } = submitAttempt(current, {
        item: activityItem,
        activity: ACTIVITY_FOR_KIND[kind],
        sessionId,
        answer,
        now: Date.now(),
      });
      persist(next);
      return attempt;
    };
  }

  function handleSelfCheck(attemptId: string, boxes: boolean[]) {
    persist(
      attachAdvisoryFeedback(current, attemptId, {
        graderId: 'self-check-rubric',
        canDriveMastery: false,
        verdict: 'unknown',
        checks: boxes.map((b, i) => ({ id: `self-check-${i}`, passed: b })),
      }),
    );
  }

  function handleContinue() {
    setDone((d) => d + 1);
    setStepState((s) => ({ step: s.step + 1, activity: computeNext(currentRef.current) }));
  }

  return (
    <div className="screen">
      <header className="session-header">
        <button className="link" onClick={onExit}>
          ← Finish for now
        </button>
        <span className="session-count">{done} done this session</span>
      </header>

      {planned === null && (
        <div className="card">
          <h2>🎉 All caught up!</h2>
          <p>
            No reviews are due and there's nothing new to learn right now. Come back tomorrow —
            spaced review works best with a little practice each day.
          </p>
          <button className="primary" onClick={onExit}>
            Back home
          </button>
        </div>
      )}

      {planned !== null && item === null && (
        <div className="card">
          <h2>{getSkill(planned.skillId).title}</h2>
          <p>
            This skill is next up, but its exercises aren't built yet — only “Because, but, so” is
            available in this early version. Check back after the next update!
          </p>
          <button className="primary" onClick={onExit}>
            Back home
          </button>
        </div>
      )}

      {planned !== null && item !== null && (
        <SessionActivity
          key={`${stepState.step}-${item.id}`}
          planned={planned}
          item={item}
          submit={makeSubmit(item, planned.kind)}
          onSelfCheck={handleSelfCheck}
          onContinue={handleContinue}
        />
      )}
    </div>
  );
}

function SessionActivity({
  planned,
  item,
  submit,
  onSelfCheck,
  onContinue,
}: {
  planned: PlannedActivity;
  item: ExerciseItem;
  submit: (answer: unknown) => AttemptRecord;
  onSelfCheck: (attemptId: string, boxes: boolean[]) => void;
  onContinue: () => void;
}) {
  const skill = getSkill(planned.skillId);
  const label = `${KIND_LABEL[planned.kind]} · ${skill.title}`;

  if (item.phase === 'worked') {
    return (
      <WorkedExampleView
        item={item}
        onDone={(answer) => {
          submit(answer);
          onContinue();
        }}
      />
    );
  }
  if (item.phase === 'recognition') {
    return <RecognitionView item={item} kindLabel={label} submit={submit} onContinue={onContinue} />;
  }
  return (
    <FreeResponseView
      item={item}
      kindLabel={label}
      submit={submit}
      onSelfCheck={onSelfCheck}
      onContinue={onContinue}
    />
  );
}
