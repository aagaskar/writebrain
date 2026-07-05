/**
 * Faded and independent because/but/so practice: the kid types the full
 * sentence. Structural grading gives immediate, specific feedback; a correct
 * answer is followed by a self-check against the exemplar (advisory only).
 */

import { useMemo, useState } from 'react';
import type {
  AttemptRecord,
  BecauseButSoFadedData,
  BecauseButSoIndependentData,
  ExerciseItem,
} from '@writebrain/engine';
import { BECAUSE_BUT_SO_RUBRIC } from '@writebrain/engine';

interface Props {
  item: ExerciseItem;
  kindLabel: string;
  submit: (answer: unknown) => AttemptRecord;
  onSelfCheck: (attemptId: string, boxes: boolean[]) => void;
  onContinue: () => void;
}

export function FreeResponseView({ item, kindLabel, submit, onSelfCheck, onContinue }: Props) {
  const data = item.data as BecauseButSoFadedData | BecauseButSoIndependentData;
  const isFaded = data.phase === 'faded';
  const starter = isFaded ? (data as BecauseButSoFadedData).starter : undefined;
  const [text, setText] = useState(starter ? `${starter} ` : '');
  const [attempt, setAttempt] = useState<AttemptRecord | null>(null);
  const [boxes, setBoxes] = useState<boolean[]>(BECAUSE_BUT_SO_RUBRIC.map(() => false));
  const [tries, setTries] = useState(0);

  const structural = attempt?.grades.find((g) => g.graderId === 'because-but-so-structural');
  const correct = attempt?.masteryVerdict === 'correct';
  const failures = useMemo(
    () => structural?.checks.filter((c) => !c.passed && c.message) ?? [],
    [structural],
  );
  const commaHint = structural?.checks.find((c) => c.id === 'comma-hint')?.message;

  function handleSubmit() {
    const a = submit({ text });
    setAttempt(a);
    setTries((t) => t + 1);
  }

  function handleTryAgain() {
    setAttempt(null);
  }

  function handleContinueAfterCorrect() {
    if (attempt) onSelfCheck(attempt.id, boxes);
    onContinue();
  }

  return (
    <div className="card exercise">
      <div className="exercise-head">
        <span className={`tag tag-${isFaded ? 'faded' : 'independent'}`}>{kindLabel}</span>
        <h2>
          Finish the sentence with <em>{data.conjunction}</em>
        </h2>
      </div>

      <p className="stem">
        Start with: <strong>{data.stem}</strong>
      </p>
      {isFaded && <p className="hint">💡 {(data as BecauseButSoFadedData).hint}</p>}

      {attempt === null || !correct ? (
        <>
          <textarea
            className="answer-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`${data.stem} ${data.conjunction} …`}
            rows={3}
            disabled={attempt !== null}
            autoFocus
          />
          {attempt === null ? (
            <button className="primary" onClick={handleSubmit} disabled={text.trim().length === 0}>
              Check my sentence
            </button>
          ) : (
            <div className="feedback feedback-incorrect">
              <p className="feedback-title">Not quite yet — look at these:</p>
              <ul>
                {failures.map((c) => (
                  <li key={c.id}>{c.message}</li>
                ))}
              </ul>
              <div className="row">
                <button className="primary" onClick={handleTryAgain}>
                  Fix it and try again
                </button>
                {tries >= 2 && (
                  <button className="secondary" onClick={onContinue}>
                    Move on for now
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="feedback feedback-correct">
          <p className="feedback-title">✅ Nice sentence!</p>
          <p className="your-sentence">{text}</p>
          {commaHint && <p className="comma-hint">{commaHint}</p>}
          <div className="self-check">
            <p>
              Compare with an example: <em>{data.exemplar}</em>
            </p>
            <p className="prompt">Check your own work:</p>
            {BECAUSE_BUT_SO_RUBRIC.map((line, i) => (
              <label key={i} className="rubric-line">
                <input
                  type="checkbox"
                  checked={boxes[i] ?? false}
                  onChange={(e) =>
                    setBoxes((b) => b.map((v, j) => (j === i ? e.target.checked : v)))
                  }
                />
                {line}
              </label>
            ))}
          </div>
          <button className="primary" onClick={handleContinueAfterCorrect}>
            Continue
          </button>
        </div>
      )}
    </div>
  );
}
