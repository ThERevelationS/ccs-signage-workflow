import { useEffect, useRef, useState } from "react";
import { ClipboardPlus, ListTodo, MoveDiagonal, MoveHorizontal, MoveVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DARK_FIELD, ToolButton } from "../ui";
import { dimensionText } from "./markup/document";
import { MEASURE_NAMES, parseMeasure } from "./markup/measure";

const DIRECTIONS = [["", "Straight between the points", MoveDiagonal], ["horizontal", "Across only", MoveHorizontal], ["vertical", "Up and down only", MoveVertical]];

// Puts the cursor in the box whenever `focus` changes to a new moment.
function useCursor(focus) {
  const box = useRef(null);
  useEffect(() => {
    if (!focus) return;
    box.current?.focus();
    box.current?.select();
  }, [focus]);
  return box;
}

const blurOnEnter = (event) => { if (event.key === "Enter") event.currentTarget.blur(); };

function TextPanel({ object, focus, onEdit, onRemove, onDone }) {
  const box = useCursor(focus);
  return (
    <div className="flex items-end gap-2">
      <Textarea
        ref={box}
        rows={Math.min(4, object.text.split("\n").length)}
        value={object.text}
        maxLength={2000}
        aria-label="Text"
        onChange={(event) => onEdit({ text: event.target.value }, "words")}
        onBlur={() => { if (!object.text.trim()) onRemove(); }}
        className={`min-h-10 flex-1 resize-none ${DARK_FIELD}`}
      />
      <Button variant="secondary" className="h-10" onClick={onDone}>Done</Button>
    </div>
  );
}

function MarkerPanel({ object, onEdit, onTask }) {
  return (
    <div className="flex gap-2">
      <Input value={object.label} maxLength={8} aria-label="Marker number or sign name" onChange={(event) => onEdit({ label: event.target.value }, "label")} onBlur={() => { if (!object.label.trim()) onEdit({ label: "?" }, "label"); }} onKeyDown={blurOnEnter} className={`h-10 w-24 text-center font-semibold ${DARK_FIELD}`} />
      <Input value={object.note} maxLength={200} placeholder="Note beside the marker (optional)" aria-label="Marker note" onChange={(event) => onEdit({ note: event.target.value }, "note")} onKeyDown={blurOnEnter} className={`h-10 flex-1 ${DARK_FIELD}`} />
      <ToolButton icon={object.task ? ListTodo : ClipboardPlus} label={object.task ? "Open its task" : "Make it a task"} onClick={onTask}><span className="max-sm:hidden">{object.task ? "Open task" : "Task"}</span></ToolButton>
    </div>
  );
}

function DimensionPanel({ object, doc, focus, onEdit }) {
  const box = useCursor(focus);
  const [text, setText] = useState(object.text);
  const [checked, setChecked] = useState(false);
  const estimate = dimensionText({ ...object, text: "" }, doc).text;
  const wrong = checked && text.trim() !== "" && !parseMeasure(text, object.unit);
  const change = (value) => {
    setText(value);
    setChecked(false);
    const measure = parseMeasure(value, object.unit);
    if (measure) onEdit({ text: measure.text, inches: measure.inches }, "measure");
    else if (!value.trim()) onEdit({ text: "", inches: null }, "measure");
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={box} value={text} aria-label="Measurement" aria-invalid={wrong} placeholder={estimate ? `${estimate} estimated` : "Like 4'-6\" or 24 1/2\""}
          onChange={(event) => change(event.target.value)} onBlur={() => setChecked(true)} onKeyDown={blurOnEnter} className={`h-10 min-w-36 flex-1 font-semibold ${DARK_FIELD}`}
        />
        <Input value={object.name} list="measure-names" maxLength={60} placeholder="Name (optional)" aria-label="What was measured" onChange={(event) => onEdit({ name: event.target.value }, "name")} onKeyDown={blurOnEnter} className={`h-10 min-w-36 flex-1 ${DARK_FIELD}`} />
        <datalist id="measure-names">{MEASURE_NAMES.map((name) => <option key={name} value={name} />)}</datalist>
        <div role="radiogroup" aria-label="Direction" className="flex">
          {DIRECTIONS.map(([axis, label, icon]) => <ToolButton key={label} role="radio" aria-checked={object.axis === axis} active={object.axis === axis} icon={icon} label={label} onClick={() => onEdit({ axis }, "axis")} />)}
        </div>
      </div>
      {wrong && <p role="alert" className="mt-1.5 px-1 text-xs text-red-300">That isn&apos;t a measurement, so it wasn&apos;t used. Try 12&quot;, 4&apos;-6&quot;, 24 1/2&quot; or 1200 mm.</p>}
      {!wrong && !object.text && estimate && <p className="mt-1.5 px-1 text-xs text-amber-300">Estimated from the photo&apos;s scale. Type the real measurement once you have it.</p>}
    </>
  );
}

const PANELS = { text: TextPanel, marker: MarkerPanel, dimension: DimensionPanel };
export const hasPanel = (object) => Boolean(PANELS[object?.type]);

export default function MarkPanel(props) {
  const Panel = PANELS[props.object.type];
  return <Panel {...props} />;
}