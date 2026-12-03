import { Label } from "@/components/ui/label";

// A custom next action created from the permit walkthrough: it becomes a
// Permitting-stage task, assigned to a person, with its own due date.
export default function PermitTaskComposer({ value, onChange, users, today }) {
  const set = (patch) => onChange({ ...value, ...patch });
  const owners = [...new Set((users || []).map((user) => user.full_name || user.email).filter(Boolean))].sort();

  return (
    <div className="space-y-2 rounded border border-slate-300 bg-white p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">Add a follow-up task</p>
      <div>
        <Label htmlFor="walkthrough-task" className="text-sm font-semibold">Task</Label>
        <input id="walkthrough-task" type="text" value={value.text} maxLength={200}
          placeholder="e.g. Call the office about the missing site plan"
          className="mt-1 block min-h-11 w-full rounded border px-3 text-base"
          onChange={(event) => set({ text: event.target.value })} />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <Label htmlFor="walkthrough-task-owner" className="text-sm font-semibold">Assigned to</Label>
          <select id="walkthrough-task-owner" value={value.assignee}
            className="mt-1 block min-h-11 w-full rounded border bg-white px-2 text-base"
            onChange={(event) => set({ assignee: event.target.value })}>
            <option value="">Unassigned</option>
            {owners.map((owner) => <option key={owner} value={owner}>{owner}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="walkthrough-task-due" className="text-sm font-semibold">Due</Label>
          <input id="walkthrough-task-due" type="date" value={value.dueDate} min={today}
            className="mt-1 block min-h-11 w-full rounded border px-3 text-base"
            onChange={(event) => set({ dueDate: event.target.value })} />
        </div>
      </div>
      <p className="text-xs text-slate-600">Shows on the Permitting task list for whoever you assign.</p>
    </div>
  );
}