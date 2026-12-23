import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { errorText, mediaCall } from "../mediaClient";
import { FilterButton } from "./FilterMenu";
import { addressToSave, savedAddress } from "./savedFilters";

const KEY = ["media", "views"];
const READY = { name: "Missing installation evidence", address: "view=evidence&show=waiting&stages=installation" };

// Filters worth coming back to: this person's own, and one to start with.
export default function SavedViews({ params, onApply }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState({ busy: false, error: "" });
  const { data, error } = useQuery({ queryKey: KEY, queryFn: () => mediaCall("views"), enabled: open });
  const current = addressToSave(params);
  const views = data?.views || [];
  const change = async (action, payload) => {
    setState({ busy: true, error: "" });
    try {
      client.setQueryData(KEY, await mediaCall(action, payload));
      setName("");
      setState({ busy: false, error: "" });
    } catch (problem) {
      setState({ busy: false, error: errorText(problem) });
    }
  };
  const apply = (address) => { setOpen(false); onApply(savedAddress(address)); };
  const row = (view) => (
    <li key={view.id || view.name} className="flex items-center">
      <button type="button" onClick={() => apply(view.address)} className="min-h-10 min-w-0 flex-1 truncate rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">{view.name}</button>
      {view.id && <Button variant="ghost" size="icon" className="h-10 w-10" disabled={state.busy} onClick={() => change("view_delete", { view_id: view.id })} aria-label={`Delete saved filter ${view.name}`}><Trash2 /></Button>}
    </li>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><FilterButton icon={Bookmark} label="Saved" /></PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2 p-2">
        <ul className="max-h-72 overflow-y-auto">
          {!views.some((view) => view.name.toLowerCase() === READY.name.toLowerCase()) && row(READY)}
          {views.map(row)}
        </ul>
        {!data && !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading saved filters" />}
        {current ? (
          <form className="flex gap-1.5 border-t pt-2" onSubmit={(event) => { event.preventDefault(); change("view_save", { name, address: current }); }}>
            <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required placeholder="Name these filters" aria-label="Name these filters" className="h-10" />
            <Button className="h-10" disabled={state.busy || !name.trim()}>Save</Button>
          </form>
        ) : <p className="border-t px-2 pt-2 text-xs text-muted-foreground">Set some filters first, then save them here.</p>}
        {(state.error || error) && <p role="alert" className="px-2 text-sm text-red-700 dark:text-red-400">{state.error || errorText(error)}</p>}
      </PopoverContent>
    </Popover>
  );
}