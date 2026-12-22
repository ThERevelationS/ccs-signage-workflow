import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, mediaCall } from "../mediaClient";
import { Section } from "./SettingsPieces";

function TagRow({ tag, first, last, busy, onRename, onChange, onMove, onRemove }) {
  const [name, setName] = useState(tag.name);
  const rename = () => {
    const next = name.trim();
    if (next && next !== tag.name) onRename(tag.name, next);
    else setName(tag.name);
  };
  return (
    <li className="flex items-center gap-1">
      <Input value={name} maxLength={40} disabled={busy} aria-label={`Tag ${tag.name}`} onChange={(event) => setName(event.target.value)} onBlur={rename} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} className={`h-10 flex-1 ${tag.archived ? "text-muted-foreground line-through" : ""}`} />
      <Button variant="ghost" size="icon" disabled={busy || first} aria-label={`Move ${tag.name} up`} onClick={() => onMove(-1)}><ArrowUp /></Button>
      <Button variant="ghost" size="icon" disabled={busy || last} aria-label={`Move ${tag.name} down`} onClick={() => onMove(1)}><ArrowDown /></Button>
      <Button variant="ghost" size="icon" disabled={busy} aria-label={tag.archived ? `Offer ${tag.name} again` : `Stop offering ${tag.name}`} title={tag.archived ? "Offer this tag again" : "Stop offering this tag"} onClick={() => onChange({ archived: !tag.archived })}>{tag.archived ? <EyeOff /> : <Eye />}</Button>
      <Button variant="ghost" size="icon" disabled={busy} aria-label={`Remove ${tag.name} from the list`} onClick={onRemove}><Trash2 /></Button>
    </li>
  );
}

// Each change saves by itself. Renaming also updates photos that have the tag.
export default function TagLibrary({ tags, onSaved }) {
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const send = async (action, payload) => {
    setBusy(true);
    setProblem("");
    try {
      onSaved(await mediaCall(action, payload));
      return true;
    } catch (error) {
      setProblem(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const save = (next) => send("tags_save", { tags: next });
  const move = (index, by) => {
    const next = [...tags];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    save(next);
  };
  const add = async (event) => {
    event.preventDefault();
    if (adding.trim() && await save([...tags, { name: adding.trim(), archived: false }])) setAdding("");
  };
  return (
    <Section title="Photo tags" text="Hiding or removing a tag stops it being offered. Photos that already have it keep it.">
      <ul className="grid gap-x-6 gap-y-1 lg:grid-cols-2">
        {tags.map((tag, index) => (
          <TagRow
            key={`${tag.name}:${problem}`} tag={tag} first={index === 0} last={index === tags.length - 1} busy={busy} onRename={(from, to) => send("tag_rename", { from, to })}
            onChange={(change) => save(tags.map((item) => (item === tag ? { ...item, ...change } : item)))} onMove={(by) => move(index, by)} onRemove={() => save(tags.filter((item) => item !== tag))}
          />
        ))}
      </ul>
      <form onSubmit={add} className="flex max-w-md gap-2">
        <Input value={adding} maxLength={40} onChange={(event) => setAdding(event.target.value)} placeholder="New tag" aria-label="New tag" className="h-10" />
        <Button type="submit" variant="outline" className="h-10" disabled={busy || !adding.trim()}><Plus />Add tag</Button>
      </form>
      {problem && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{problem}</p>}
    </Section>
  );
}