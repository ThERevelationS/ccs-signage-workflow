// Opening a photo for markup, and turning the finished markup into files.
import { loadImage, saveToDevice, shrink, sizeOf, toJpeg } from "../imageTools";
import { mediaCall } from "../mediaClient";
import { patchPhotos } from "../mediaCache";
import { seedTile } from "../tiles";
import { sendPart } from "../upload/transport";
import { emptyDocument } from "./markup/document";
import { flatten } from "./markup/draw";

// Opens on the small copy, which is quick on a phone. The original is only
// fetched when something needs the extra detail.
export async function openMarkup(asset) {
  const { version, document, links } = await mediaCall("annotation_open", { media_id: asset.id });
  const open = (link) => (link ? loadImage(link.url) : Promise.reject(new Error("missing")));
  let original = null;
  const openOriginal = () => (original ||= open(links.original));
  const photo = await open(links.preview).catch(openOriginal).catch(() => {
    throw new Error("This photo's format can't be opened here. Try it on the phone that took it.");
  });
  const [width, height] = asset.width && asset.height ? [asset.width, asset.height] : sizeOf(photo);
  return { version, doc: document || emptyDocument(width, height), photo, loadFull: () => openOriginal().catch(() => null) };
}

const usesLogo = (doc) => doc.objects.some((object) => object.type === "logo");

function requireLogo(doc, logo) {
  if (usesLogo(doc) && !logo) throw new Error("Your company logo couldn't be loaded, so it would be missing from this photo. Delete the logo or try again.");
}

export async function saveMarkup({ asset, doc: drawn, base, photo, loadFull, logo }) {
  // Text that was started and left empty isn't worth keeping.
  const doc = { ...drawn, objects: drawn.objects.filter((object) => object.type !== "text" || object.text.trim()) };
  requireLogo(doc, logo);
  const parts = {};
  let thumb = null;
  if (doc.objects.length || doc.adjusted) {
    // A crop keeps only part of the photo, so it's cut from the sharper original.
    const flat = flatten(doc, (doc.crop && await loadFull()) || photo, logo, 2048);
    const files = { edited_preview: await toJpeg(flat, 0.88), edited_thumb: await shrink(flat, 480, 0.8) };
    thumb = files.edited_thumb.blob;
    const { targets } = await mediaCall("annotation_targets", { media_id: asset.id });
    await Promise.all(Object.entries(files).map(async ([part, file]) => {
      parts[part] = await sendPart({ ...file, target: targets[part], name: `${asset.id}-${part}-${Date.now()}.jpg` });
    }));
  }
  const saved = await mediaCall("annotation_save", { media_id: asset.id, document: doc, base_version: base, parts });
  if (thumb) seedTile(saved.asset, thumb);
  patchPhotos([asset.id], () => saved.asset);
  return saved;
}

// The marked-up photo at the size it was taken.
export async function downloadMarkup({ asset, doc, photo, loadFull, logo }) {
  requireLogo(doc, logo);
  const { blob } = await toJpeg(flatten(doc, await loadFull() || photo, logo), 0.92);
  saveToDevice(blob, `${asset.file_name.replace(/\.[^.]+$/, "")} marked up.jpg`);
}

export async function saveFullSize(asset, logoUrl) {
  const source = await openMarkup(asset);
  const logo = usesLogo(source.doc) && logoUrl ? await loadImage(logoUrl).catch(() => null) : null;
  await downloadMarkup({ asset, ...source, logo });
}