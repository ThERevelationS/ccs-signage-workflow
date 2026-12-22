import { X } from "lucide-react";
import { clockTime, dayTitle } from "../gallery/galleryModel";
import { ToolButton } from "../ui";

export default function ViewerHeader({ asset, position, onClose, children }) {
  return (
    <header className="flex items-center gap-2 px-2 pb-1 pt-[max(6px,env(safe-area-inset-top))]">
      <ToolButton icon={X} label="Close" hint="Esc" onClick={onClose} />
      <div className="min-w-0 flex-1 leading-tight">
        {asset && (
          <>
            <p className="truncate text-sm font-semibold">{asset.client_name}{asset.job_ref && <span className="font-normal text-neutral-400"> · {asset.job_ref}</span>}</p>
            <p className="truncate text-xs text-neutral-400">{[dayTitle(asset.captured_day), clockTime(asset), asset.uploaded_by_name].filter(Boolean).join(" · ")}</p>
          </>
        )}
      </div>
      {position && <span className="shrink-0 px-2 text-xs text-neutral-400 tabular-nums">{position}</span>}
      {children}
    </header>
  );
}