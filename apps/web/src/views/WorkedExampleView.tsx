/**
 * Worked example: narrated steps revealed one at a time, with embedded
 * self-explanation questions the kid must answer before moving on.
 */

import { useState } from 'react';
import type { BecauseButSoWorkedData, ExerciseItem, WorkedAnswer } from '@writebrain/engine';

interface Props {
  item: ExerciseItem;
  onDone: (answer: WorkedAnswer) => void;
}

export function WorkedExampleView({ item, onDone }: Props) {
  const data = item.data as BecauseButSoWorkedData;
  const [visibleSteps, setVisibleSteps] = useState(1);
  const [choices, setChoices] = useState<number[]>([]);
  // Index of the self-explanation currently being answered (within the
  // visible step), or null if the visible step needs no answer / is answered.
  const [pendingChoice, setPendingChoice] = useState<number | null>(null);

  const steps = data.steps;
  const current = steps[visibleSteps - 1];
  const currentNeedsAnswer =
    current?.selfExplanation !== undefined &&
    choices.length < countSelfExplanations(data, visibleSteps);
  const atEnd = visibleSteps >= steps.length && !currentNeedsAnswer;

  function countSelfExplanations(d: BecauseButSoWorkedData, upTo: number): number {
    return d.steps.slice(0, upTo).filter((s) => s.selfExplanation).length;
  }

  function choose(idx: number) {
    if (pendingChoice !== null) return;
    setPendingChoice(idx);
  }

  function confirmChoice() {
    if (pendingChoice === null) return;
    setChoices((c) => [...c, pendingChoice]);
    setPendingChoice(null);
  }

  return (
    <div className="card exercise">
      <div className="exercise-head">
        <span className="tag tag-worked">Watch how it's done</span>
        <h2>
          “{data.stem}” + <em>{data.conjunction}</em>
        </h2>
      </div>

      {steps.slice(0, visibleSteps).map((step, i) => {
        const isCurrent = i === visibleSteps - 1;
        const se = step.selfExplanation;
        const seIndex = countSelfExplanations(data, i + 1) - 1;
        const answered = se && choices.length > seIndex;
        const chosenIdx = answered ? choices[seIndex] : pendingChoice;
        return (
          <div key={i} className="worked-step">
            <p>{step.text}</p>
            {se && (isCurrent || answered) && (
              <div className="self-explain">
                <p className="prompt">{se.prompt}</p>
                <div className="choices">
                  {se.choices.map((choice, ci) => (
                    <button
                      key={ci}
                      className={[
                        'choice',
                        (answered || pendingChoice !== null) && ci === se.correctIndex ? 'choice-correct' : '',
                        (answered || pendingChoice !== null) && ci === chosenIdx && ci !== se.correctIndex
                          ? 'choice-wrong'
                          : '',
                      ].join(' ')}
                      disabled={answered || (isCurrent && pendingChoice !== null && !answered)}
                      onClick={() => isCurrent && !answered && choose(ci)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
                {(answered || (isCurrent && pendingChoice !== null)) && (
                  <p className="explanation">{se.explanation}</p>
                )}
                {isCurrent && pendingChoice !== null && !answered && (
                  <button className="primary" onClick={confirmChoice}>
                    Got it
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}

      {!currentNeedsAnswer && !atEnd && (
        <button className="primary" onClick={() => setVisibleSteps((n) => n + 1)}>
          Next step
        </button>
      )}
      {atEnd && (
        <div className="worked-finish">
          <p className="exemplar">
            Finished sentence: <strong>{data.exemplar}</strong>
          </p>
          <button className="primary" onClick={() => onDone({ selfExplanationChoices: choices })}>
            Done — my turn next
          </button>
        </div>
      )}
    </div>
  );
}
