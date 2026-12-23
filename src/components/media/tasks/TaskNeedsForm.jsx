import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { errorText } from "../mediaClient";
import { useMediaSetup } from "../useMediaSetup";
import CountField from "./CountField";
import { saveNeeds } from "./taskActions";

const BLANK = { photos: 0, videos: 0, before: false, tags: [], marked_up: false, measured: false, fresh: false, note: false, number: null };
const SWITCHES = [
  ["before", "A photo from before the work"],
  ["marked_up", "A photo with markup"],
  ["measured", "A photo with a measurement typed on it"],
  ["note", "A written explanation"],
];
const MOST_TAGS = 5;

function SwitchRow({ label, checked, onChange }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

// Decides what a task needs before anyone can mark it done.
export default function TaskNeedsForm({ task, rules, onClose }) {
  const { tags } = useMediaSetup();
  const [draft, setDraft] = useState({ ...BLANK, ...rules });
  const [state, setState] = useState({ busy: false, error: "" });
  const set = (values) => setDraft((known) => ({ ...known, ...values }));
  const setNumber = (values) => set({ number: { label: "", unit: "", ...draft.number, ...values } });
  const flip = (tag) => set({ tags: draft.tags.includes(tag) ? draft.tags.filter((one) => one !== tag) : [...draft.tags, tag] });

  const save = async (event) => {
    event.preventDefault();
    setState({ busy: true, error: "" });
    try {
      await saveNeeds(task, { rules: draft });
      onClose();
    } catch (error) {
      setState({ busy: false, error: errorText(error) });
    }
  };

  return (
    <form onSubmit={save}>
      <h3 className="text-sm font-semibold">What must be there before it can be finished</h3>
      <div className="mt-2 divide-y">
        <CountField label="Photos of the finished work" value={draft.photos} most={20} onChange={(photos) => set({ photos })} />
        <CountField label="Videos" value={draft.videos} most={5} onChange={(videos) => set({ videos })} />
        {(draft.photos > 0 || draft.videos > 0) && <SwitchRow label="Only ones taken with this app after the task was added" checked={draft.fresh} onChange={(fresh) => set({ fresh })} />}
        {SWITCHES.map(([key, label]) => <SwitchRow key={key} label={label} checked={draft[key]} onChange={(on) => set({ [key]: on })} />)}
        <div role="group" aria-label="A number to fill in" className="py-3">
          <p className="mb-2 text-sm">A number to fill in</p>
          <div className="flex gap-2">
            <Input value={draft.number?.label || ""} maxLength={60} placeholder="Like Amp draw" aria-label="What the number is" onChange={(event) => setNumber({ label: event.target.value })} className="h-10 flex-1" />
            <Input value={draft.number?.unit || ""} maxLength={20} placeholder="Unit" aria-label="Unit" onChange={(event) => setNumber({ unit: event.target.value })} className="h-10 w-24" />
          </div>
        </div>
        {tags.length > 0 && (
          <div role="group" aria-label="A photo with each of these tags" className="py-3">
            <p className="mb-2 text-sm">A photo with each of these tags</p>
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const on = draft.tags.includes(tag);
                return <button key={tag} type="button" aria-pressed={on} disabled={!on && draft.tags.length >= MOST_TAGS} onClick={() => flip(tag)} className={cn("min-h-9 rounded-full border px-3 text-sm transition-colors disabled:opacity-40", on ? "border-violet-600 bg-violet-600 text-white" : "hover:bg-accent")}>{tag}</button>;
              })}
            </div>
          </div>
        )}
      </div>
      {state.error && <p role="alert" className="mb-2 text-sm text-red-700 dark:text-red-400">{state.error}</p>}
      <div className="flex gap-2 border-t pt-4">
        <Button type="submit" className="h-11 flex-1 bg-violet-600 text-white hover:bg-violet-700" disabled={state.busy}>Save</Button>
        <Button type="button" variant="outline" className="h-11" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}