import { useCallback, useEffect, useRef, useState } from "react";
import { clipFormat } from "./useCamera";

export const CLIP_SECONDS = 60;

// Records a short clip from the open camera and hands back the finished file.
export function useClipRecorder(stream, onClip) {
  const [seconds, setSeconds] = useState(null);
  const recorder = useRef(null);
  const latest = useRef(onClip);
  latest.current = onClip;

  const stop = useCallback(() => { if (recorder.current?.state === "recording") recorder.current.stop(); }, []);
  const start = useCallback(() => {
    const type = clipFormat();
    const parts = [];
    const made = new window.MediaRecorder(stream.current, { mimeType: type, videoBitsPerSecond: 6_000_000 });
    const startedAt = Date.now();
    made.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
    made.onstop = () => {
      setSeconds(null);
      if (parts.length) latest.current(new Blob(parts, { type: "video/mp4" }), startedAt);
    };
    made.start(1000);
    recorder.current = made;
    setSeconds(0);
  }, [stream]);

  const recording = seconds !== null;
  useEffect(() => {
    if (!recording) return undefined;
    const timer = setInterval(() => setSeconds((known) => (known === null ? known : known + 1)), 1000);
    return () => clearInterval(timer);
  }, [recording]);
  useEffect(() => { if (seconds >= CLIP_SECONDS) stop(); }, [seconds, stop]);
  useEffect(() => stop, [stop]);
  return { seconds, recording, start, stop };
}