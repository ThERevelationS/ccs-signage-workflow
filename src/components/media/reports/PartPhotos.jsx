import { memo, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import MediaThumb from "../MediaThumb";
import RowTools from "../templates/RowTools";
import { moved } from "../templates/templateWords";
import { byDate } from "./reportModel";
import Toggle from "./Toggle";

// The photo's place in the list. Typing another number takes it there.
function Position({ at, of, onGo }) {
  const [text, setText] = useState(null);
  const go = () => {
    const to = Number(text);
    if (to >= 1 && to <= of && to !== at) onGo(to - at);
    setText(null);
  };
  return (
    <Input
      inputMode="numeric" className="h-10 w-12 shrink-0 px-1 text-center tabular-nums" value={text ?? String(at)} aria-label={`Position of photo ${at} of ${of}`} onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value.replace(/\D/g, ""))} onBlur={go} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
    />
  );
}

const PhotoRow = memo(function PhotoRow({ photo, asset, place, count, side, act }) {
  const name = side ? `the ${side.toLowerCase()} photo` : `photo ${place + 1}`;
  return (
    <li className="flex flex-wrap items-start gap-3 py-3 sm:flex-nowrap">
      {side ? <span className="w-12 shrink-0 pt-2 text-sm font-medium">{side}</span> : <Position at={place + 1} of={count} onGo={(by) => act.move(photo.id, by)} />}
      <span className="h-16 w-20 shrink-0 overflow-hidden rounded-md"><MediaThumb asset={asset} /></span>
      <div className="order-last basis-full sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0">
        <Textarea rows={2} maxLength={500} className="min-h-16" value={photo.caption} placeholder={asset.description || "Caption (optional)"} aria-label={`Caption of ${name}`} onChange={(event) => act.edit(photo.id, { caption: event.target.value })} />
        {asset.annotated && <Toggle label="Show its markup" checked={photo.marked} onChange={(marked) => act.edit(photo.id, { marked })} />}
      </div>
      <span className="ml-auto"><RowTools name={name} onMove={(by) => act.move(photo.id, by)} onRemove={() => act.remove(photo.id)} /></span>
    </li>
  );
});

export default function PartPhotos({ part, assets, onChange, onPick }) {
  const compare = part.kind === "compare";
  const shown = part.photos.filter(({ id }) => assets.has(id));
  const gone = part.photos.length - shown.length;
  const act = useMemo(() => {
    const set = (work) => onChange(({ photos }) => ({ photos: [...work(photos.filter(({ id }) => assets.has(id))), ...photos.filter(({ id }) => !assets.has(id))] }));
    return {
      edit: (id, values) => set((list) => list.map((one) => (one.id === id ? { ...one, ...values } : one))),
      move: (id, by) => set((list) => moved(list, list.findIndex((one) => one.id === id), by)),
      remove: (id) => set((list) => list.filter((one) => one.id !== id)),
      sort: (way) => set((list) => byDate(list, assets, way)),
    };
  }, [onChange, assets]);

  return (
    <div>
      {gone > 0 && <p className="text-sm text-muted-foreground">{gone === 1 ? "1 photo was" : `${gone} photos were`} deleted or moved to another job, so it won&apos;t print {gone === 1 ? "it" : "them"}.</p>}
      <ol className="divide-y">
        {shown.map((photo, place) => <PhotoRow key={photo.id} photo={photo} asset={assets.get(photo.id)} place={place} count={shown.length} side={compare ? ["Before", "After"][place] : ""} act={act} />)}
      </ol>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {(!compare || shown.length < 2) && <Button type="button" variant="outline" className="h-11" onClick={onPick}><Plus className="text-violet-600" />{compare ? `Choose the ${shown.length ? "after" : "before"} photo` : "Add photos"}</Button>}
        {!compare && shown.length > 1 && (
          <>
            <Button type="button" variant="ghost" className="h-11" onClick={() => act.sort(1)}>Oldest first</Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => act.sort(-1)}>Newest first</Button>
          </>
        )}
      </div>
    </div>
  );
}