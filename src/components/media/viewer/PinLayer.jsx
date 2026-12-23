import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { openTask } from "../tasks/openTask";
import { STATUS, statusOf, taskKey } from "../tasks/taskModel";
import { toShown } from "./pinFrame";

const COLORS = { open: "bg-violet-600", overdue: "bg-red-600", blocked: "bg-amber-600", done: "bg-emerald-600" };
// More labels than this would cover the photo, so they wait for a pointer. A
// phone has no room for any; there a tap on the pin opens the task.
const MOST_LABELS = 4;

// Task pins over the photo. They stay the same size at every zoom, with the
// point of the drop on the exact spot. They're never part of the photo itself,
// so downloads and shared copies don't carry them.
export default function PinLayer({ tasks, frame, view, picture, slide, inert }) {
  const pins = tasks.filter((task) => task.pin).map((task) => ({ task, spot: toShown(task.pin, frame) })).filter(({ spot }) => spot);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ transform: `translateX(${slide}px)` }}>
      {pins.map(({ task, spot }) => {
        const status = statusOf(task);
        return (
          <button
            key={taskKey(task)}
            type="button"
            disabled={inert}
            onClick={() => openTask(task)}
            aria-label={`Pin ${task.number}, ${STATUS[status]}: ${task.text}`}
            style={{ left: view.x + spot.x * picture.w * view.scale, top: view.y + spot.y * picture.h * view.scale }}
            className={cn("group/pin absolute h-12 w-11 -translate-x-1/2 -translate-y-full outline-none", !inert && "pointer-events-auto")}
          >
            <span className={cn("absolute bottom-[6px] left-1/2 grid h-7 w-7 -translate-x-1/2 rotate-45 place-items-center rounded-full rounded-br-none border-2 border-white shadow-md group-focus-visible/pin:ring-2 group-focus-visible/pin:ring-violet-400", COLORS[status])}>
              <span className="-rotate-45 text-xs font-bold text-white">{status === "done" ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : task.number}</span>
            </span>
            <span
              className={cn(
                "absolute top-1.5 max-w-40 truncate rounded-md bg-black/80 px-2 py-1 text-xs font-medium text-white max-md:hidden",
                spot.x > 0.6 ? "right-[calc(100%-4px)]" : "left-[calc(100%-4px)]", pins.length > MOST_LABELS && "hidden group-hover/pin:block group-focus-visible/pin:block",
              )}
              aria-hidden="true"
            >
              {task.text}
            </span>
          </button>
        );
      })}
    </div>
  );
}