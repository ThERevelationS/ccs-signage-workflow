import { useCallback, useEffect, useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Loader2 } from "lucide-react";
import DayHeader from "./DayHeader";
import PhotoTile from "./PhotoTile";
import { groupByDay } from "./galleryModel";
import { useScrollArea, useScrollMemory } from "./useScrollArea";

const GAP = 8;
const DAY_HEIGHT = 48;
const CAPTION = 20;
const SIZES = {
  small: { width: 132, atLeast: 3, shape: 1 },
  medium: { width: 210, atLeast: 2, shape: 0.8 },
  large: { width: 330, atLeast: 1, shape: 0.72 },
};

function buildRows(items, columns) {
  return groupByDay(items).flatMap(({ day, photos }) => {
    const rows = [{ key: `day ${day}`, day, photos }];
    for (let i = 0; i < photos.length; i += columns) rows.push({ key: photos[i].id, photos: photos.slice(i, i + columns) });
    return rows;
  });
}

// Only the rows near the screen exist at any moment, so a job with thousands of
// photos scrolls as easily as one with ten.
export default function PhotoGrid({ items, display, showJob, selection, more, placeKey, onOpen, onSelectDay }) {
  const list = useRef(null);
  const { scroller, width, top } = useScrollArea(list);
  const size = SIZES[display.size] || SIZES.medium;
  const columns = Math.max(size.atLeast, Math.floor((width + GAP) / (size.width + GAP)));
  const photoHeight = Math.round(((width - GAP * (columns - 1)) / columns) * size.shape);
  const rowHeight = photoHeight + GAP + (showJob ? CAPTION : 0) + (display.tags ? CAPTION : 0);
  const rows = useMemo(() => buildRows(items, columns), [items, columns]);

  const estimateSize = useCallback((index) => (rows[index].day === undefined ? rowHeight : DAY_HEIGHT), [rows, rowHeight]);
  // A new key function is also what tells the list to measure its rows again.
  const getItemKey = useCallback((index) => rows[index]?.key ?? rowHeight, [rows, rowHeight]);
  const virtual = useVirtualizer({ count: rows.length, getScrollElement: () => scroller, estimateSize, getItemKey, scrollMargin: top, overscan: 3 });
  useScrollMemory(scroller, list, placeKey, width > 0 && rows.length > 0);

  const visible = virtual.getVirtualItems();
  const lastShown = visible.at(-1)?.index ?? 0;
  const { available, loading, failed, load } = more;
  useEffect(() => {
    if (available && !loading && !failed && lastShown >= rows.length - 5) load();
  }, [available, loading, failed, load, lastShown, rows.length]);

  return (
    <>
      <div ref={list} className="relative w-full" style={{ height: virtual.getTotalSize() }}>
        {width > 0 && visible.map((entry) => {
          const row = rows[entry.index];
          return (
            <div key={entry.key} className="absolute inset-x-0 top-0" style={{ height: entry.size, transform: `translateY(${entry.start - top}px)` }}>
              {row.day !== undefined ? (
                <DayHeader day={row.day} photos={row.photos} partial={available && row.photos.at(-1) === items.at(-1)} selection={selection} onSelect={onSelectDay} />
              ) : (
                <div className="grid" style={{ gap: GAP, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                  {row.photos.map((asset) => (
                    <PhotoTile
                      key={asset.id}
                      asset={asset}
                      height={photoHeight}
                      display={display}
                      showJob={showJob}
                      selected={selection.selected.has(asset.id)}
                      selecting={selection.active}
                      onOpen={onOpen}
                      onToggle={selection.toggle}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {available && (
        <div className="flex h-16 items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
          {failed ? <>More photos couldn&apos;t be loaded. <button type="button" onClick={load} className="font-medium text-violet-700 underline dark:text-violet-300">Try again</button></>
            : <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading more photos" />}
        </div>
      )}
    </>
  );
}