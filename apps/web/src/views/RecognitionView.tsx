/**
 * Recognition (multiple-choice) items: used by confirmation reviews of
 * provisionally-placed skills (and later by the placement test UI).
 */

import { useState } from 'react';
import type { AttemptRecord, ExerciseItem } from '@writebrain/engine';

interface Props {
  item: ExerciseItem;
  kindLabel: string;
  submit: (answer: unknown) => AttemptRecord;
  onContinue: () => void;
}

export function RecognitionView({ item, kindLabel, submit, onContinue }: Props) {
  const data = item.data as { prompt: string; choices: string[]; correctIndex: number };
  const [attempt, setAttempt] = useState<AttemptRecord | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);

  const correct = attempt?.masteryVerdict === 'correct';

  function choose(idx: number) {
    if (attempt) return;
    setChosen(idx);
    setAttempt(submit(idx));
  }

  return (
    <div className="card exercise">
      <div className="exercise-head">
        <span className="tag tag-review">{kindLabel}</span>
        <h2>{data.prompt}</h2>
      </div>
      <div className="choices choices-stack">
        {data.choices.map((choice, i) => (
          <button
            key={i}
            className={[
              'choice',
              attempt && i === data.correctIndex ? 'choice-correct' : '',
              attempt && i === chosen && i !== data.correctIndex ? 'choice-wrong' : '',
            ].join(' ')}
            disabled={attempt !== null}
            onClick={() => choose(i)}
          >
            {choice}
          </button>
        ))}
      </div>
      {attempt && (
        <div className={`feedback ${correct ? 'feedback-correct' : 'feedback-incorrect'}`}>
          <p className="feedback-title">{correct ? '✅ Right!' : 'Not this time.'}</p>
          {!correct && (
            <p>The best answer is highlighted. We'll practice this skill together soon.</p>
          )}
          <button className="primary" onClick={onContinue}>
            Continue
          </button>
        </div>
      )}
    </div>
  );
}
