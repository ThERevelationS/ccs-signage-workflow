import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import MediaThumb from "../MediaThumb";

const REACH = 14;

// The photos on either side of this one. Only these few are drawn, however
// large the gallery is.
export default function Filmstrip({ items, index, onShow }) {
  const current = useRef(null);
  const first = Math.max(0, index - REACH);
  // Braces matter: newer browsers return a promise here, which React would run as cleanup.
  useEffect(() => { current.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [index]);
  return (
    <div className="flex h-[72px] shrink-0 items-center gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] max-md:hidden" role="group" aria-label="Nearby photos">
      {items.slice(first, index + REACH + 1).map((item, offset) => {
        const active = first + offset === index;
        return (
          <button
            key={item.id}
            ref={active ? current : undefined}
            type="button"
            aria-label={`Photo ${first + offset + 1}`}
            aria-current={active || undefined}
            onClick={() => onShow(item.id)}
            className={cn("h-14 w-[72px] shrink-0 overflow-hidden rounded-md opacity-60 outline-none transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-violet-400", active && "opacity-100 ring-2 ring-violet-500")}
          >
            <MediaThumb asset={item} />
          </button>
        );
      })}
    </div>
  );
}