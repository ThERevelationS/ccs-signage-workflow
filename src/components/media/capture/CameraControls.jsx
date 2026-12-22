import { SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ToolButton } from "../ui";
import { isFinished, useUploads } from "../upload/useUploads";
import { clipFormat } from "./useCamera";

const MODES = [["photo", "Photo"], ["video", "Video"]];

export default function CameraControls({ mode, onMode, recording, busy, disabled, onShoot, taken, last, onFlip, onClose }) {
  const left = useUploads().filter((item) => taken.includes(item.id) && !isFinished(item)).length;
  const label = mode === "photo" ? "Take photo" : recording ? "Stop recording" : "Start recording";
  return (
    <div className="px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3">
      {clipFormat() && !recording && (
        <div role="radiogroup" aria-label="What to take" className="mb-3 flex justify-center gap-1">
          {MODES.map(([value, text]) => (
            <ToolButton key={value} role="radio" aria-checked={mode === value} active={mode === value} label={text} onClick={() => onMode(value)} className="h-9 rounded-full px-4 md:h-9">{text}</ToolButton>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 items-center">
        <div className="flex items-center gap-2" role="status">
          {last && <img src={last} alt="Last photo taken" className="h-12 w-12 rounded-lg object-cover" />}
          {taken.length > 0 && (
            <span className="text-xs leading-tight text-neutral-300">
              <span className="block text-sm font-semibold text-neutral-50">{taken.length} taken</span>
              {left ? `${left} uploading` : "All uploaded"}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onShoot}
          disabled={disabled}
          aria-label={label}
          className="mx-auto grid h-[76px] w-[76px] place-items-center rounded-full border-4 border-neutral-50 outline-none focus-visible:ring-4 focus-visible:ring-violet-500 disabled:opacity-40"
        >
          <span
            className={cn(
              "transition-[transform,width,height,border-radius] duration-150",
              recording ? "h-8 w-8 rounded-md" : "h-[60px] w-[60px] rounded-full",
              mode === "photo" ? "bg-neutral-50" : "bg-red-600",
              busy && "scale-90",
            )}
          />
        </button>
        <div className="flex justify-end gap-1">
          <ToolButton icon={SwitchCamera} label="Switch camera" disabled={recording} onClick={onFlip} />
          {taken.length > 0 && <Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={recording} onClick={onClose}>Done</Button>}
        </div>
      </div>
    </div>
  );
}