import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DARK_FIELD } from "../ui";
import { parseMeasure } from "./markup/measure";

// Sets the photo's scale from one known length, so new dimensions can show an
// estimate. The warning stays in view the whole time.
export default function ScalePanel({ line, calibration, unit, onSet, onClear }) {
  const [text, setText] = useState(calibration?.text || "");
  const [wrong, setWrong] = useState(false);
  const box = useRef(null);
  useEffect(() => { if (line) box.current?.focus(); }, [line]);

  if (!line && !calibration) {
    return <p className="px-1 text-sm">Drag along something you know the size of, like a door or an existing sign face.</p>;
  }
  const submit = (event) => {
    event.preventDefault();
    const measure = parseMeasure(text, unit);
    if (!measure || !measure.inches) setWrong(true);
    else onSet({ points: line || calibration.points, inches: measure.inches, text: measure.text });
  };
  return (
    <form onSubmit={submit}>
      <div className="flex items-center gap-2">
        <Input ref={box} value={text} onChange={(event) => { setText(event.target.value); setWrong(false); }} aria-label="Real length of the line" aria-invalid={wrong} placeholder="How long is it? Like 7' or 80&quot;" className={`h-10 flex-1 font-semibold ${DARK_FIELD}`} />
        <Button type="submit" className="h-10 bg-violet-600 text-white hover:bg-violet-700">Set scale</Button>
        {calibration && <Button type="button" variant="ghost" className="h-10 text-neutral-200 hover:bg-neutral-800 hover:text-neutral-50" onClick={onClear}>Remove</Button>}
      </div>
      <p role={wrong ? "alert" : undefined} className={`mt-1.5 px-1 text-xs ${wrong ? "text-red-300" : "text-amber-300"}`}>
        {wrong ? "Enter a measurement, like 12\", 4'-6\" or 1200 mm." : "Sizes from a photo are estimates. Angle, depth and lens distortion throw them off, so measure on site before building."}
      </p>
    </form>
  );
}