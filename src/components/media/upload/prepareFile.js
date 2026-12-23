// Gets one file ready on the device: checks it, fingerprints it, reads when and
// where it was taken, and makes the small copies the gallery shows.
import { loadImage, shrink, sizeOf } from "../imageTools";
import { parseExif } from "./exif";

const MB = 1024 * 1024;
const LIMITS = { photo: 50 * MB, video: 100 * MB };
const EXTENSIONS = {
  jpg: "photo", jpeg: "photo", png: "photo", webp: "photo", heic: "photo", heif: "photo",
  mp4: "video", m4v: "video", mov: "video", qt: "video",
};

export const PHOTO_TYPES = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";
export const VIDEO_TYPES = "video/mp4,video/quicktime,.mp4,.mov,.m4v";

export function kindOf(file) {
  if (/^image\/(jpe?g|png|webp|hei[cf])$/i.test(file.type)) return "photo";
  if (/^video\/(mp4|quicktime|x-m4v)$/i.test(file.type)) return "video";
  return EXTENSIONS[file.name.split(".").pop().toLowerCase()] || "";
}

export function fileProblem(file) {
  const kind = kindOf(file);
  if (!kind) return "This isn't a supported photo or video. Use JPEG, PNG, WebP, HEIC, MP4 or MOV.";
  if (!file.size) return "This file is empty.";
  if (file.size > LIMITS[kind]) return `This ${kind} is ${Math.ceil(file.size / MB)} MB. The limit is ${LIMITS[kind] / MB} MB.`;
  return "";
}

const two = (value) => String(value).padStart(2, "0");
const localStamp = (date) => ({
  captured_at: date.toISOString(),
  captured_day: `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`,
  captured_time: `${two(date.getHours())}:${two(date.getMinutes())}`,
});

export async function fingerprint(buffer) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const smallCopies = async (source) => {
  const [preview, thumb] = [await shrink(source, 2048, 0.86), await shrink(source, 480, 0.8)];
  const [width, height] = sizeOf(source);
  return { width, height, parts: { preview, thumb } };
};

async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  // Some browsers can't open every phone format. The original still uploads,
  // and storage makes its own preview where it can.
  try {
    return await smallCopies(await loadImage(url));
  } catch {
    return { parts: {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function readVideo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let timer = null;
    const finish = async (hasFrame) => {
      clearTimeout(timer);
      video.onseeked = null;
      video.onerror = null;
      const details = { duration: video.duration, width: video.videoWidth, height: video.videoHeight, parts: {} };
      const copies = hasFrame ? await smallCopies(video).catch(() => null) : null;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(copies ? { ...details, ...copies } : details);
    };
    timer = setTimeout(() => finish(false), 10_000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadedmetadata = () => { video.currentTime = Math.min(1, (video.duration || 0) / 2); };
    video.onseeked = () => finish(true);
    video.onerror = () => finish(false);
    video.src = url;
  });
}

export async function prepareFile(file, capture = {}) {
  const kind = kindOf(file);
  const buffer = await file.arrayBuffer().catch(() => {
    throw Object.assign(new Error("This file can't be read any more. Add it again."), { local: true });
  });
  const checksum = await fingerprint(buffer);
  const embedded = kind === "photo" ? parseExif(buffer) : {};
  const { parts, ...shape } = kind === "photo" ? await readPhoto(file) : await readVideo(file);

  let taken = { ...localStamp(new Date()), captured_source: "upload" };
  if (file.lastModified) taken = { ...localStamp(new Date(file.lastModified)), captured_source: "file_date" };
  if (embedded.captured_at) {
    const { captured_at, captured_day, captured_time } = embedded;
    taken = { captured_at, captured_day, captured_time, captured_source: "exif" };
  }
  if (capture.takenAt) taken = { ...localStamp(new Date(capture.takenAt)), captured_source: "camera" };

  return {
    fields: {
      name: file.name, mime: file.type, size: file.size, checksum, ...shape, ...taken,
      orientation: embedded.orientation, gps: embedded.gps || capture.gps,
    },
    parts: { original: { blob: file, width: shape.width, height: shape.height, ext: file.name.split(".").pop().toLowerCase() }, ...parts },
  };
}