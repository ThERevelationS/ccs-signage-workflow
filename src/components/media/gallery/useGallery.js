import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { mediaCall } from "../mediaClient";
import { listKey } from "../mediaCache";
import { uniqueById } from "./galleryModel";

// One gallery, read a page at a time. Changing a filter keeps the old photos on
// screen until the new ones arrive; changing jobs never does.
export function useGallery({ jobId, filters, oldestFirst }) {
  const query = useInfiniteQuery({
    queryKey: listKey(jobId, filters, oldestFirst),
    queryFn: ({ pageParam }) => mediaCall("list", {
      filters: { ...filters, ...(jobId ? { work_order_id: jobId } : {}) }, oldest_first: oldestFirst, limit: 60, cursor: pageParam,
    }),
    initialPageParam: "",
    getNextPageParam: (page) => (page.has_more ? page.next_cursor : undefined),
    placeholderData: (previous, before) => (before?.queryKey[2] === (jobId || "all") ? previous : undefined),
  });
  const items = useMemo(() => uniqueById(query.data?.pages.flatMap((page) => page.items) || []), [query.data]);
  const [first] = query.data?.pages || [];
  return { ...query, items, total: first?.total ?? null, job: first?.job || null };
}