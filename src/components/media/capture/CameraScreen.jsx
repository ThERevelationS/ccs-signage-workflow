import { useEffect, useRef, useState } from "react";
import { CameraOff, Loader2, MapPin, PenLine, X, Zap, ZapOff } from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { clipLength } from "../gallery/galleryModel";
import { rememberJob } from "../jobs";
import { errorText } from "../mediaClient";
import { FullScreen, ToolButton } from "../ui";
import { addUploads } from "../upload/uploadManager";
import { useUploads } from "../upload/useUploads";
import { useMediaSetup } from "../useMediaSetup";
import CameraControls from "./CameraControls";
import { useCamera } from "./useCamera";
import { CLIP_SECONDS, useClipRecorder } from "./useClipRecorder";
import { useDevicePlace } from "./useDevicePlace";

const REVIEW = "ccsPhotoReview";
const STUCK = ["failed", "storage", "offline"];

export default function CameraScreen({ job, task, prompt, tags, description, taken, last, onTaken, onReview, onClose }) {
  const { capture } = useMediaSetup();
  const [facing, setFacing] = useState("environment");
  const [mode, setMode] = useState("photo");
  const [review, setReview] = useState(() => localStorage.getItem(REVIEW) === "1");
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState("");
  const camera = useCamera({ facing, sound: mode === "video" });
  const place = useDevicePlace(capture.location);
  const uploads = useUploads();
  const flash = useRef(null);

  const keep = (blob, takenAt, video) => {
    const name = `${video ? "Video" : "Photo"} ${format(takenAt, "yyyy-MM-dd HHmmss")}.${video ? "mp4" : "jpg"}`;
    const file = new File([blob], name, { type: blob.type || "image/jpeg" });
    const [id] = addUploads([file], { job, task, tags, description, capture: { takenAt, gps: place.read() } });
    rememberJob(job.id);
    onTaken(id, video ? null : blob);
    return id;
  };
  const clip = useClipRecorder(camera.stream, (blob, startedAt) => keep(blob, startedAt, true));

  const takePhoto = async () => {
    setBusy(true);
    const takenAt = Date.now();
    navigator.vibrate?.(20);
    flash.current.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: 220 });
    try {
      const id = keep(await camera.takePhoto(), takenAt, false);
      if (review) setReviewing(id);
    } catch (error) {
      toast({ variant: "destructive", title: "That photo wasn't taken", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };
  const shoot = () => {
    if (!camera.ready || reviewing || busy) return;
    if (mode === "photo") takePhoto();
    else if (clip.recording) clip.stop();
    else clip.start();
  };

  // Markup is saved onto the stored photo, so the editor opens once it's there.
  const waiting = reviewing ? uploads.find((item) => item.id === reviewing) : null;
  useEffect(() => {
    if (!waiting) return;
    if (waiting.asset) onReview(waiting.asset);
    else if (STUCK.includes(waiting.status)) {
      toast({ title: "Saved on this device", description: "You can mark it up as soon as it has uploaded." });
      setReviewing("");
    }
  }, [waiting, onReview]);

  return (
    <FullScreen title={`Camera for ${job.client_name}`} onClose={onClose} onKey={(event) => { if (event.key === " ") { event.preventDefault(); shoot(); } }}>
      <div className="flex items-center gap-1 px-2 pb-1 pt-[max(6px,env(safe-area-inset-top))]">
        <ToolButton icon={X} label="Close camera" onClick={onClose} />
        <span className="min-w-0 flex-1 truncate text-center text-sm font-medium">{task?.text || job.client_name}</span>
        {place.found && <MapPin className="h-4 w-4 text-emerald-400" aria-label="Location is recorded with each photo" />}
        {camera.torch && <ToolButton icon={torch ? Zap : ZapOff} label={torch ? "Turn light off" : "Turn light on"} active={torch} onClick={() => { camera.setTorch(!torch); setTorch(!torch); }} />}
        <ToolButton icon={PenLine} label="Mark up after each photo" active={review} onClick={() => { localStorage.setItem(REVIEW, review ? "0" : "1"); setReview(!review); }} />
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={camera.video} playsInline muted className={cn("absolute inset-0 h-full w-full object-contain", facing === "user" && "-scale-x-100")} />
        <div ref={flash} className="pointer-events-none absolute inset-0 bg-neutral-50 opacity-0" />
        {clip.recording && <p role="timer" className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-red-600 px-3 py-1 text-sm font-semibold tabular-nums">{clipLength(clip.seconds)} / {clipLength(CLIP_SECONDS)}</p>}
        {camera.ready && !clip.recording && prompt}
        {!camera.ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center" role="status">
            {camera.error ? (
              <>
                <CameraOff className="h-9 w-9 text-neutral-400" aria-hidden="true" />
                <p className="max-w-sm text-sm">{camera.error}</p>
                <Button variant="secondary" onClick={camera.retry}>Try again</Button>
              </>
            ) : <Loader2 className="h-8 w-8 animate-spin" aria-label="Starting camera" />}
          </div>
        )}
        {waiting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70" role="status">
            <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
            <p className="text-sm">Saving it so you can mark it up</p>
            <Button variant="secondary" onClick={() => setReviewing("")}>Keep taking photos</Button>
          </div>
        )}
      </div>
      <CameraControls
        mode={mode} onMode={setMode} recording={clip.recording} busy={busy} disabled={!camera.ready || Boolean(reviewing)} onShoot={shoot}
        taken={taken} last={last} onFlip={() => setFacing(facing === "user" ? "environment" : "user")} onClose={onClose}
      />
    </FullScreen>
  );
}