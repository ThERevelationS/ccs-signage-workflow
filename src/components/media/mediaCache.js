// Keeps every open gallery in step after a change, without reloading the pages
// a person has already scrolled through.
import { queryClientInstance as client } from "@/lib/query-client";
import { hasFilters, insertPhoto } from "./gallery/galleryModel";

const LISTS = ["media", "list"];
export const listKey = (jobId, filters, oldestFirst) => [...LISTS, jobId || "all", filters, oldestFirst];
export const summaryKey = (jobId) => ["media", "summary", jobId];
export const itemKey = (id) => ["media", "item", id];
export const reloadLists = () => client.invalidateQueries({ queryKey: LISTS });

// Tags, markup, moves and deletions can all change what a task or a checklist
// still needs, so those screens are read again after any of them.
const TASK_DATA = ["task", "photoTasks", "punchList", "taskMarks", "checklist", "checklists"];
export const recheckTasks = (kinds = TASK_DATA) => client.invalidateQueries({ queryKey: ["media"], predicate: ({ queryKey }) => kinds.includes(queryKey[1]) });
let recheckTimer = null;
const recheckSoon = () => {
  clearTimeout(recheckTimer);
  recheckTimer = setTimeout(() => recheckTasks(), 300);
};

const eachList = (edit) => {
  for (const [key, data] of client.getQueriesData({ queryKey: LISTS })) {
    if (data) client.setQueryData(key, { ...data, pages: edit(data.pages, key) });
  }
};

let refreshTimer = null;
function refreshSoon() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    client.invalidateQueries({ queryKey: ["media", "summary"] });
    client.invalidateQueries({ queryKey: ["media", "people"] });
    client.invalidateQueries({ queryKey: ["media", "timeline"] });
    client.invalidateQueries({ queryKey: LISTS, predicate: ({ queryKey }) => hasFilters(queryKey[3]) || queryKey[3].deleted });
  }, 1500);
}

export function photoAdded(asset) {
  eachList((pages, [, , scope, filters, oldestFirst]) => {
    const belongs = (scope === "all" || scope === asset.work_order_id) && !hasFilters(filters) && !filters.deleted;
    return belongs ? insertPhoto(pages, asset, oldestFirst) : pages;
  });
  if (asset.task_links || asset.checklist_links) recheckSoon();
  refreshSoon();
}

export function patchPhotos(ids, change) {
  const chosen = new Set(ids);
  eachList((pages) => pages.map((page) => ({ ...page, items: page.items.map((item) => (chosen.has(item.id) ? { ...item, ...change(item) } : item)) })));
  for (const id of ids) client.setQueryData(itemKey(id), (known) => known && { ...known, asset: { ...known.asset, ...change(known.asset) } });
  client.invalidateQueries({ queryKey: ["media", "summary"] });
  recheckTasks();
}

// `stays` keeps a photo in some lists, such as the company feed after it moves
// from one job to another.
export function dropPhotos(ids, stays = () => false) {
  const chosen = new Set(ids);
  eachList((pages, key) => {
    if (stays(key)) return pages;
    let dropped = 0;
    const next = pages.map((page) => {
      const items = page.items.filter((item) => !chosen.has(item.id));
      dropped += page.items.length - items.length;
      return { ...page, items };
    });
    return next.map((page) => (typeof page.total === "number" ? { ...page, total: Math.max(0, page.total - dropped) } : page));
  });
  recheckTasks();
  refreshSoon();
}