import { useMemo, useRef, useState } from "react";
import { errorText } from "../mediaClient";
import { saveAnswer } from "./checklistActions";
import { evaluate, factsOf } from "./model";

const NOTHING = {};

// An answer shows the moment it's given and stays on screen until the server has
// it. One that couldn't be saved is kept too, with a way to try again.
export function useAnswers(state) {
  const [waiting, setWaiting] = useState(NOTHING);
  const latest = useRef(state);
  latest.current = state;
  const lines = useRef({});

  const answers = useMemo(() => {
    const merged = { ...state?.checklist.answers };
    for (const [item, { answer }] of Object.entries(waiting)) {
      if (answer) merged[item] = answer;
      else delete merged[item];
    }
    return merged;
  }, [state, waiting]);
  const view = useMemo(() => (state ? evaluate(state.checklist.definition, answers, factsOf(state)) : null), [state, answers]);

  // Changes to one answer are sent in the order they were made.
  const save = (item, answer) => {
    const turn = {};
    setWaiting((known) => ({ ...known, [item]: { answer, turn } }));
    const settle = (change) => setWaiting((known) => (known[item]?.turn === turn ? change(known) : known));
    lines.current[item] = (lines.current[item] || Promise.resolve())
      .then(() => saveAnswer(latest.current, item, answer))
      .then(() => settle(({ [item]: _saved, ...rest }) => rest), (error) => settle((known) => ({ ...known, [item]: { answer, turn, error: errorText(error) } })));
  };
  const retry = (item) => save(item, waiting[item].answer);
  return { answers, view, waiting, save, retry };
}