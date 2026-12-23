import { useState } from "react";
import { Loader2 } from "lucide-react";
import MultiUserSelectInline from "@/components/shared/MultiUserSelectInline";
import { Button } from "@/components/ui/button";
import { CcsDateField } from "@/components/ui/ccs-date-field";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TOP } from "../ui";
import { useStaff } from "./useStaff";

export default function NewTaskForm({ text: given = "", busy, children, onSave }) {
  const staff = useStaff();
  const [text, setText] = useState(given);
  const [people, setPeople] = useState([]);
  const [due, setDue] = useState("");
  const [proof, setProof] = useState(false);

  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ text: text.trim(), people, due, proof }); }} className="space-y-4">
      <div>
        <Label htmlFor="new-task">What needs doing?</Label>
        <Textarea id="new-task" autoFocus value={text} maxLength={1000} onChange={(event) => setText(event.target.value)} className="mt-1.5" />
      </div>
      {children}
      <div className="grid grid-cols-2 gap-3">
        <div className="min-w-0">
          <Label>Who does it</Label>
          <MultiUserSelectInline users={staff} selectedUsers={people} onSelectionChange={setPeople} placeholder="Choose people" ariaLabel="Who does it" className="mt-1.5 !h-10 w-full !max-w-none !rounded-md !px-3 !text-sm hover:!bg-accent" contentClassName={TOP} />
        </div>
        <div className="min-w-0">
          <Label htmlFor="new-task-due">Due</Label>
          <div className="mt-1.5"><CcsDateField id="new-task-due" value={due} onChange={(event) => setDue(event.target.value)} className="!h-10 text-sm" /></div>
        </div>
      </div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
        Needs a photo of the finished work
        <Switch checked={proof} onCheckedChange={setProof} />
      </label>
      <Button type="submit" className="h-11 w-full bg-violet-600 text-white hover:bg-violet-700" disabled={busy || !text.trim()}>{busy && <Loader2 className="animate-spin" />}Add task</Button>
    </form>
  );
}