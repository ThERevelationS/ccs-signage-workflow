import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { mediaCall } from "../mediaClient";
import { photoTasksKey } from "../tasks/taskCache";

const SHOWN = "ccsPhotoPins";

// The tasks one photo is on, which of them are pinned to a spot on it, and
// placing a pin. `plain` shows the photo without its markup.
export function usePhotoTasks(asset, plain) {
  const [visible, setVisible] = useState(() => localStorage.getItem(SHOWN) !== "0");
  // null, or { task } while the next tap sets a pin: for that task when there
  // is one, otherwise for a task still to be chosen.
  const [placing, setPlacing] = useState(null);
  useEffect(() => setPlacing(null), [asset?.id]);

  // A marked-up copy may be turned or cropped, so a pin can only be placed on
  // it once it's known how it was made.
  const reworked = Boolean(asset?.annotated) && !plain;
  const { data } = useQuery({
    queryKey: photoTasksKey(asset),
    queryFn: () => mediaCall("photo_tasks", { media_id: asset.id }),
    enabled: Boolean(asset) && (asset.task_links > 0 || (Boolean(placing) && reworked)),
  });
  const tasks = useMemo(() => {
    let number = 0;
    return (data?.tasks || []).map((task) => (task.pin ? { ...task, number: (number += 1) } : task));
  }, [data]);

  return {
    tasks,
    frame: reworked ? data?.frame || null : null,
    ready: !reworked || Boolean(data),
    visible: visible || Boolean(placing),
    toggle: () => { localStorage.setItem(SHOWN, visible ? "0" : "1"); setVisible(!visible); },
    placing,
    place: (task = null) => setPlacing({ task }),
    stopPlacing: () => setPlacing(null),
  };
}