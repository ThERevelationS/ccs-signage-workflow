import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { parseMeasure } from "../editor/markup/measure";
import { cleanAnswer } from "./model";

const HINTS = { measure: `Like 4'-6" or 1200 mm` };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const shown = (item, value) => String((item.kind === "measure" ? value?.text : value) ?? "");

function read(item, text) {
  if (item.kind !== "measure") return cleanAnswer(item, text);
  return cleanAnswer(item, text.trim() ? { text, inches: null, ...parseMeasure(text) } : null);
}

// Anything typed: words, numbers and measurements. It saves in pauses and when
// someone moves on. Mistakes are only pointed out once they've moved on.
export default function TypedAnswer({ item, value, disabled, labelId, onChange }) {
  const [text, setText] = useState(shown(item, value));
  const [problem, setProblem] = useState("");
  const box = useRef(null);
  const saved = shown(item, value);
  useEffect(() => { if (document.activeElement !== box.current) setText(saved); }, [saved]);

  const keep = useRef(null);
  keep.current = (leaving) => {
    try {
      const next = read(item, text);
      if (!same(next, value)) onChange(next);
      if (leaving) setText(shown(item, next));
      setProblem("");
    } catch (error) {
      if (leaving) setProblem(error.message);
    }
  };
  useEffect(() => {
    if (text === saved) return undefined;
    const timer = setTimeout(() => keep.current(false), 900);
    return () => clearTimeout(timer);
  }, [text, saved]);
  // Closing the window right after typing must not lose the last words.
  useEffect(() => () => keep.current(false), []);

  const number = ["whole", "decimal"].includes(item.kind);
  const Box = item.kind === "long" ? Textarea : Input;
  return (
    <div>
      <div className="flex items-center gap-2">
        <Box
          ref={box} value={text} disabled={disabled} aria-labelledby={labelId} aria-invalid={Boolean(problem)} placeholder={HINTS[item.kind]}
          {...(item.kind === "long" ? { rows: 3, maxLength: 4000 } : { type: number ? "number" : "text", step: "any", inputMode: number ? (item.kind === "whole" ? "numeric" : "decimal") : undefined, maxLength: 300 })}
          onChange={(event) => setText(event.target.value)} onBlur={() => keep.current(true)} onKeyDown={(event) => { if (event.key === "Enter" && item.kind !== "long") event.currentTarget.blur(); }}
          className={item.kind === "long" ? undefined : number || item.kind === "measure" ? "h-11 max-w-56" : "h-11"}
        />
        {item.unit && <span className="shrink-0 text-sm text-muted-foreground">{item.unit}</span>}
      </div>
      {problem && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-400">{problem}</p>}
    </div>
  );
}