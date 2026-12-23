import { useState } from "react";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/components/ui/use-toast";
import { deletePhotos, restorePhotos } from "./bulk";
import { errorText } from "./mediaClient";
import { useAsk } from "./ui";

const plural = (count) => `${count} ${count === 1 ? "photo" : "photos"}`;
const failed = (title, error) => toast({ variant: "destructive", title, description: errorText(error) });

export async function restoreWithNotice(ids) {
  try {
    const { restored } = await restorePhotos(ids);
    toast({ title: `Restored ${plural(restored)}` });
    return true;
  } catch (error) {
    failed("Nothing was restored", error);
    return false;
  }
}

// Deleting is never final, so it happens right away with an Undo instead of
// asking first. Only photos that are on a task are asked about, in `dialog`.
// Deleted photos can also be found later under More filters.
export function useDeletePhotos() {
  const [busy, setBusy] = useState(false);
  const { ask, dialog } = useAsk();
  const remove = async (ids) => {
    setBusy(true);
    try {
      const { deleted, skipped } = await deletePhotos(ids, (text) => ask({ title: `Delete ${ids.length === 1 ? "this photo" : plural(ids.length)}?`, text, action: "Delete" }));
      if (!deleted) return false;
      toast({
        title: `Deleted ${plural(deleted)}`,
        description: skipped ? `${skipped} added by other people stayed.` : undefined,
        action: <ToastAction altText="Undo" onClick={() => restoreWithNotice(ids)}>Undo</ToastAction>,
      });
      return true;
    } catch (error) {
      failed("Nothing was deleted", error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, remove, dialog };
}