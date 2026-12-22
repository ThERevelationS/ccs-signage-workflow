// Markup versions. Each save adds a version and names the one it started from,
// so two people editing the same photo can never overwrite each other silently.
import { auditMedia, MediaContext, requireAsset, requireJob } from './mediaContext.ts';
import { linkParts } from './mediaLinks.ts';
import { EDITED_PARTS, mediaError } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { loadMediaSettings } from './mediaSettings.ts';
import { deleteDriveFile } from './mediaStorageDrive.ts';
import { confirmParts, openParts } from './mediaUploads.ts';

const MAX_DOCUMENT = 600_000;

// The document is drawn by the browser; the server only checks its shape and
// size. Unknown versions are refused instead of being half understood later.
function checkDocument(document: any) {
  if (!document || typeof document !== 'object' || document.format !== 1 || !Array.isArray(document.objects)) {
    throw mediaError('That markup could not be read.');
  }
  if (document.objects.length > 1000) throw mediaError('That markup has too many objects.');
  if (JSON.stringify(document).length > MAX_DOCUMENT) throw mediaError('That markup is too large to save.', 413);
  return document;
}

async function requireEditablePhoto(ctx: MediaContext, id: unknown) {
  const asset = await requireAsset(ctx, id);
  if (asset.kind !== 'photo') throw mediaError('Only photos can be marked up.');
  if (asset.status !== 'ready') throw mediaError('This photo is not available to mark up.', 409);
  return asset;
}

async function versionRow(ctx: MediaContext, mediaId: string, version: number) {
  const rows = await ctx.db.MediaAnnotation.filter({ media_id: mediaId, company_id: ctx.companyId, version }, 'created_date', 1);
  return rows?.[0] || null;
}

export async function openAnnotation(ctx: MediaContext, body: any) {
  const asset = await requireEditablePhoto(ctx, body?.media_id);
  const version = Number(body?.version) || asset.annotation_version || 0;
  const [row, originals, previews] = await Promise.all([
    version ? versionRow(ctx, asset.id, version) : null,
    linkParts(ctx, [asset], 'original'),
    linkParts(ctx, [asset], asset.objects?.preview?.status === 'stored' ? 'preview' : 'drive_preview'),
  ]);
  if (version && !row) throw mediaError('That version could not be found.', 404);
  return {
    version: asset.annotation_version || 0,
    document: row?.document || null,
    links: { original: originals[asset.id] || null, preview: previews[asset.id] || null },
  };
}

// Where the browser should put the two rendered copies before saving.
export async function openEditedParts(ctx: MediaContext, body: any) {
  const asset = await requireEditablePhoto(ctx, body?.media_id);
  const [settings, job] = await Promise.all([loadMediaSettings(ctx), requireJob(ctx, asset.work_order_id)]);
  return { targets: await openParts(ctx, settings, job, asset, EDITED_PARTS, false) };
}

// Told apart from other problems so the editor can offer to save on top.
const newerVersion = (asset: any) =>
  Object.assign(mediaError(`${asset?.edited_by_name || 'Someone else'} saved a newer version while you were editing.`, 409), { code: 'newer_version' });

export async function saveAnnotation(ctx: MediaContext, body: any) {
  const asset = await requireEditablePhoto(ctx, body?.media_id);
  const document = checkDocument(body?.document);
  const base = Number(body?.base_version) || 0;
  if (base !== (asset.annotation_version || 0)) throw newerVersion(asset);
  const annotated = document.objects.length > 0 || document.adjusted === true;
  const { objects, problems } = await confirmParts(ctx, asset, body?.parts, EDITED_PARTS);
  const problem = Object.values(problems)[0];
  if (problem) throw problem;
  // Without its rendered copies the gallery would keep showing the plain photo
  // while claiming it was marked up.
  if (annotated && EDITED_PARTS.some((part) => !objects[part])) throw mediaError('The marked-up copies did not finish uploading.', 409);

  const version = base + 1;
  const now = new Date().toISOString();
  const values: any = { annotation_version: version, annotated, edited_at: now, edited_by_name: String(ctx.user.full_name || ctx.user.email) };
  for (const part of EDITED_PARTS) values[`objects.${part}`] = objects[part] || { status: 'missing' };

  // The version row is written first, then the photo is moved to it only if it
  // is still on the version this edit started from.
  const row = await ctx.db.MediaAnnotation.create({
    company_id: ctx.companyId, media_id: asset.id, version, document, object_count: document.objects.length,
    saved_by_email: ctx.user.email, saved_by_name: String(ctx.user.full_name || ''), saved_at: now,
  });
  const moved = await ctx.db.MediaAsset.updateMany({ id: asset.id, annotation_version: asset.annotation_version ?? 0 }, { $set: values });
  if (moved?.updated !== 1) {
    await ctx.db.MediaAnnotation.delete(row.id);
    throw newerVersion(await ctx.db.MediaAsset.get(asset.id));
  }
  // Rendered copies can always be drawn again from the saved version, so the
  // ones this save replaced are cleared out of Google Drive.
  const replaced = EDITED_PARTS.map((part) => asset.objects?.[part]).filter((object) => object?.provider === 'google_drive' && object.key);
  if (replaced.length) ctx.defer(Promise.all(replaced.map((object) => deleteDriveFile(ctx.base44, object.key))));

  await auditMedia(ctx, 'markup_saved', `${asset.file_name} (${asset.client_name}): version ${version}, ${document.objects.length} objects`);
  const [shown] = await publicWithTiles(ctx, [await ctx.db.MediaAsset.get(asset.id)]);
  return { asset: shown, version };
}

export async function listVersions(ctx: MediaContext, body: any) {
  const asset = await requireAsset(ctx, body?.media_id);
  const page = await ctx.db.MediaAnnotation.filter(
    { media_id: asset.id, company_id: ctx.companyId },
    { sort: '-version', limit: 50, fields: ['id', 'version', 'object_count', 'saved_by_name', 'saved_at'] },
  );
  return { current: asset.annotation_version || 0, versions: page.items };
}