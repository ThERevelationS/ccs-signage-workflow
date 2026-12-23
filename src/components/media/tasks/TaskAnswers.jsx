import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "../mediaClient";
import { saveAnswers } from "./taskActions";

// Saves when someone moves on. What they typed stays put if it can't save.
export default function TaskAnswers({ task, rules, answers, locked }) {
  const [note, setNote] = useState(answers.note || "");
  const [number, setNumber] = useState(String(answers.number ?? ""));
  const [status, setStatus] = useState({ text: "", failed: false });

  const save = async () => {
    if (note.trim() === (answers.note || "") && number.trim() === String(answers.number ?? "")) return;
    setStatus({ text: "Saving", failed: false });
    try {
      await saveAnswers(task, { note, number });
      setStatus({ text: "Saved", failed: false });
    } catch (error) {
      setStatus({ text: `Not saved. ${errorText(error)}`, failed: true });
    }
  };

  return (
    <div className="mt-3 space-y-3">
      {rules.note && (
        <div>
          <Label htmlFor="task-note">Explanation</Label>
          <Textarea id="task-note" value={note} maxLength={4000} disabled={locked} onChange={(event) => setNote(event.target.value)} onBlur={save} className="mt-1.5" />
        </div>
      )}
      {rules.number && (
        <div>
          <Label htmlFor="task-number">{rules.number.label}</Label>
          <div className="mt-1.5 flex items-center gap-2">
            <Input id="task-number" type="number" step="any" inputMode="decimal" value={number} disabled={locked} onChange={(event) => setNumber(event.target.value)} onBlur={save} className="h-10 w-36" />
            {rules.number.unit && <span className="text-sm text-muted-foreground">{rules.number.unit}</span>}
          </div>
        </div>
      )}
      <p role="status" className={`min-h-4 text-xs ${status.failed ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>
        {status.text}{status.failed && <button type="button" onClick={save} className="ml-1 font-medium underline">Try again</button>}
      </p>
    </div>
  );
}