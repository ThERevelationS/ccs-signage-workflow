import { useCallback, useEffect, useRef, useState } from "react";
import { newCanvas, toJpeg } from "../imageTools";

const PROBLEMS = {
  NotAllowedError: "The camera is blocked. Allow it in your browser's settings for this site, then try again.",
  NotFoundError: "This device doesn't have a camera.",
  NotReadableError: "Another app is using the camera. Close it, then try again.",
};
// Below this many pixels, asking the camera for a full-size still is worth the wait.
const SHARP_ENOUGH = 5_000_000;

const stop = (stream) => stream?.getTracks().forEach((track) => track.stop());

export const clipFormat = () =>
  ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4"].find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || "";

export function useCamera({ facing, sound }) {
  const video = useRef(null);
  const stream = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ ready: false, error: "", torch: false });

  useEffect(() => {
    let live = true;
    setState({ ready: false, error: "", torch: false });
    const begin = async () => {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: "NotFoundError" });
      const media = await navigator.mediaDevices.getUserMedia({ audio: sound, video: { facingMode: { ideal: facing }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (!live) return stop(media);
      stream.current = media;
      const [track] = media.getVideoTracks();
      track.onended = () => { if (live) setState({ ready: false, error: "The camera stopped.", torch: false }); };
      video.current.srcObject = media;
      await video.current.play();
      if (live) setState({ ready: true, error: "", torch: Boolean(track.getCapabilities?.().torch) });
      return undefined;
    };
    begin().catch((error) => { if (live) setState({ ready: false, error: PROBLEMS[error.name] || "The camera couldn't be started.", torch: false }); });
    return () => {
      live = false;
      stop(stream.current);
      stream.current = null;
    };
  }, [facing, sound, attempt]);

  const takePhoto = useCallback(async () => {
    const { videoWidth: width, videoHeight: height } = video.current;
    if (width * height < SHARP_ENOUGH && window.ImageCapture) {
      const still = await new window.ImageCapture(stream.current.getVideoTracks()[0]).takePhoto().catch(() => null);
      if (still?.size) return still;
    }
    const { canvas, context } = newCanvas(width, height);
    context.drawImage(video.current, 0, 0);
    return (await toJpeg(canvas, 0.92)).blob;
  }, []);

  const setTorch = useCallback((on) => stream.current?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }).catch(() => {}), []);
  const retry = useCallback(() => setAttempt((known) => known + 1), []);
  return { ...state, video, stream, takePhoto, setTorch, retry };
}