// Makes a report's PDF on this device: opens its photos at the size they are
// printed, lays the pages out and draws them. The PDF tools only load here.
import regularUrl from "pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf?url";
import boldUrl from "pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf?url";
import { loadImage, newCanvas, shrink } from "../imageTools";
import { photoLinks } from "../links";
import { drawPages, fontsOf, openPdf } from "./drawPdf";
import { layOut } from "./layout";

const AT_ONCE = 4;
// About 35 MB of photos, whatever their number. Only very long reports have to
// print them less sharply than 200 dots per inch.
const MOST_PIXELS = 130_000_000;

let fontFiles = null;
const readFont = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error("The report's font couldn't be loaded. Check your connection and try again.");
  return new Uint8Array(await response.arrayBuffer());
};
function loadFonts() {
  fontFiles ||= Promise.all([regularUrl, boldUrl].map(readFont)).then(([normal, bold]) => ({ normal, bold }));
  fontFiles.catch(() => { fontFiles = null; });
  return fontFiles;
}

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

async function openLogo(url) {
  const image = await loadImage(url).catch(() => null);
  if (!image?.naturalWidth) return null;
  const scale = Math.min(1, 720 / image.naturalWidth);
  const { canvas, context } = newCanvas(image.naturalWidth * scale, image.naturalHeight * scale);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, "image/png"); });
  return { bytes: await bytesOf(blob), width: canvas.width, height: canvas.height };
}

async function openPhotos(pictures, { signal, onProgress }) {
  const waiting = [...pictures];
  const links = {};
  for (const [part, group] of [["shown", waiting.filter(([, one]) => one.marked)], ["preview", waiting.filter(([, one]) => !one.marked)]]) {
    links[part] = group.length ? await photoLinks(group.map(([, one]) => one.photo), part) : {};
  }
  const inches = waiting.reduce((sum, [, { width, height }]) => sum + (width * height) / 72 ** 2, 0);
  const sharpness = Math.min(200, Math.max(100, Math.sqrt(MOST_PIXELS / (inches || 1))));
  const files = new Map();
  let done = 0;
  onProgress(0, pictures.size);
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      signal?.throwIfAborted();
      const [key, { photo, marked, width, height }] = next;
      const link = links[marked ? "shown" : "preview"][photo.id];
      const file = link && await loadImage(link.url).then((image) => shrink(image, (Math.max(width, height) / 72) * sharpness, 0.82)).catch(() => null);
      if (file) files.set(key, { bytes: await bytesOf(file.blob), width: file.width, height: file.height });
      done += 1;
      onProgress(done, pictures.size);
    }
  }));
  return files;
}

// `missed` is how many photos couldn't be opened. Their places say so.
export async function buildReport({ report, parts, signal, onProgress = () => {} }) {
  const { branding, orientation } = report.look;
  const [{ jsPDF }, fonts, logo] = await Promise.all([import("jspdf"), loadFonts(), branding && parts.company.logo_url ? openLogo(parts.company.logo_url) : null]);
  const doc = openPdf(jsPDF, orientation, fonts);
  const { pages, pictures } = layOut({ report, parts, logo, fonts: fontsOf(doc) });
  const photos = await openPhotos(pictures, { signal, onProgress });
  signal?.throwIfAborted();
  drawPages(doc, pages, { photos, logo, title: report.title, author: parts.company.name });
  return { blob: doc.output("blob"), pages: pages.length, missed: pictures.size - photos.size, operation_id: crypto.randomUUID() };
}