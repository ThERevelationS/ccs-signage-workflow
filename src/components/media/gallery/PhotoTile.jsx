import { memo, useRef } from "react";
import { Link } from "react-router-dom";
import { Check, ListTodo, PenLine, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import MediaThumb from "../MediaThumb";
import { jobPhotosPath } from "../jobs";
import { clipLength, clockTime, dayTitle, initials } from "./galleryModel";

const SCRIM = { backgroundImage: "linear-gradient(to top, rgb(0 0 0 / 0.65), transparent)" };
const HOLD_MS = 450;

function PhotoTile({ asset, height, selected, selecting, display, showJob, onOpen, onToggle }) {
  const hold = useRef(null);
  const time = clockTime(asset);

  // Pressing and holding starts a selection on a touch screen.
  const press = (event) => {
    if (event.pointerType === "mouse") return;
    hold.current = setTimeout(() => {
      hold.current = "held";
      navigator.vibrate?.(15);
      onToggle(asset.id);
    }, HOLD_MS);
  };
  const release = () => {
    if (hold.current === "held") return;
    clearTimeout(hold.current);
    hold.current = null;
  };
  const click = (event) => {
    if (hold.current === "held") hold.current = null;
    else if (selecting || event.ctrlKey || event.metaKey || event.shiftKey) onToggle(asset.id, event.shiftKey);
    else onOpen(asset.id);
  };

  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={click}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={release}
        onContextMenu={(event) => { if (hold.current) event.preventDefault(); }}
        aria-label={`${asset.kind === "video" ? "Video" : "Photo"} from ${asset.client_name}, ${dayTitle(asset.captured_day)}${time ? ` at ${time}` : ""}, by ${asset.uploaded_by_name}`}
        style={{ height, WebkitTouchCallout: "none" }}
        className={cn(
          "relative block w-full select-none overflow-hidden rounded-lg bg-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 dark:bg-slate-800",
          selected && "ring-4 ring-violet-600 focus-visible:ring-4 focus-visible:ring-violet-700",
        )}
      >
        <MediaThumb asset={asset} className="transition-transform duration-300 motion-safe:group-hover:scale-[1.03]" />
        {(display.time || display.people) && (
          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 px-2 pb-1.5 pt-7 text-xs font-medium text-white" style={SCRIM}>
            <span className="tabular-nums">{display.time && time}</span>
            {display.people && (
              <span title={asset.uploaded_by_name} className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-violet-600 text-[10px] font-semibold">
                {initials(asset.uploaded_by_name)}
              </span>
            )}
          </span>
        )}
        <span className="absolute right-1.5 top-1.5 flex gap-1 text-white">
          {asset.task_links > 0 && <span title="On a task" className="grid h-6 w-6 place-items-center rounded-md bg-black/60"><ListTodo className="h-3.5 w-3.5" aria-label="On a task" /></span>}
          {asset.annotated && <span title="Marked up" className="grid h-6 w-6 place-items-center rounded-md bg-black/60"><PenLine className="h-3.5 w-3.5" aria-label="Marked up" /></span>}
          {asset.kind === "video" && (
            <span className="flex h-6 items-center gap-1 rounded-md bg-black/60 px-1.5 text-[11px] font-medium tabular-nums">
              <Play className="h-3 w-3 fill-current" aria-label="Video" />{asset.duration_seconds ? clipLength(asset.duration_seconds) : ""}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label="Select"
        onClick={(event) => onToggle(asset.id, event.shiftKey)}
        className={cn(
          "absolute left-0 top-0 grid h-10 w-10 place-items-center outline-none transition-opacity focus-visible:opacity-100",
          selecting ? "opacity-100" : "pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100",
        )}
      >
        <span className={cn("grid h-6 w-6 place-items-center rounded-full border-2 border-white shadow", selected ? "bg-violet-600 text-white" : "bg-black/30")}>
          {selected && <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
        </span>
      </button>
      {showJob && (
        <Link to={jobPhotosPath(asset.work_order_id)} title={`Open ${asset.client_name}`} className="mt-1 block h-4 truncate text-xs leading-4 text-slate-700 hover:text-violet-700 hover:underline dark:text-slate-300 dark:hover:text-violet-300">
          {asset.client_name}{asset.job_ref && <span className="text-muted-foreground"> · {asset.job_ref}</span>}
        </Link>
      )}
      {display.tags && <p className="mt-1 h-4 truncate text-xs leading-4 text-muted-foreground" title={asset.tags.join(", ")}>{asset.tags.join(", ") || "No tags"}</p>}
    </div>
  );
}

export default memo(PhotoTile);