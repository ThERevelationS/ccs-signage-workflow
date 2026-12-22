import { useEffect, useRef, useState } from "react";

const holdsFiles = (event) => [...(event.dataTransfer?.types || [])].includes("Files");

// Files dropped on an area, or pasted anywhere on the page while it's in front.
export function useFileDrop(onFiles, enabled = true) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const latest = useRef(onFiles);
  latest.current = onFiles;

  useEffect(() => {
    if (!enabled) return undefined;
    const onPaste = (event) => {
      const files = [...(event.clipboardData?.files || [])];
      if (!files.length || event.target.closest?.("input, textarea, [contenteditable=true]")) return;
      event.preventDefault();
      latest.current(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [enabled]);

  const settle = (next) => {
    depth.current = next;
    setOver(next > 0);
  };
  const bind = {
    onDragEnter: (event) => { if (holdsFiles(event)) { event.preventDefault(); settle(depth.current + 1); } },
    onDragOver: (event) => { if (holdsFiles(event)) event.preventDefault(); },
    onDragLeave: (event) => { if (holdsFiles(event)) settle(Math.max(0, depth.current - 1)); },
    onDrop: (event) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      settle(0);
      onFiles([...event.dataTransfer.files]);
    },
  };
  return { over: over && enabled, bind: enabled ? bind : {} };
}