// Upload lifecycle. The browser sends file bytes straight to storage; these
// steps reserve the record, confirm the file really arrived, and only then make
// the photo visible. Repeating any step is safe.
import { jobStamp, loadJobs, MediaContext, requireAsset, requireJob } from './mediaContext.ts';
import { linkParts, signAppFiles } from './mediaLinks.ts';
import { categoryOf, cleanUpload, EDITED_PARTS, MEDIA_LIMITS, MEDIA_PARTS, mediaError, mediaTypeOf, publicAsset, sniffMediaType } from './mediaModel.ts';
import { driveRootId, loadMediaSettings, placeFile, routeFor } from './mediaSettings.ts';
import { openDriveUpload, readDriveFile } from './mediaStorageDrive.ts';
import { advanceTransfers, queueCopy, runTransfer } from './mediaTransfers.ts';

const storedPart = (asset: any, part: string) => asset?.objects?.[part]?.status === 'stored';

async function withThumb(ctx: MediaContext, asset: any) {
  const links = await linkParts(ctx, [asset], 'thumb');
  return publicAsset(asset, links[asset.id] ? { thumb: links[asset.id] } : {});
}

// Tells the browser where the original should go: private app storage, or a
// one-file Google Drive session.
async function openOriginal(ctx: MediaContext, settings: any, job: any, asset: any) {
  const reserved = asset.objects?.original;
  const provider = reserved?.provider || routeFor(ctx, settings, job, categoryOf(asset.kind)).provider;
  if (provider !== 'google_drive') return { method: 'app' };
  if (reserved?.key) {
    const arrived = await readDriveFile(ctx.base44, reserved.key);
    if (arrived) return { method: 'drive', key: reserved.key, already_sent: true };
  }
  const { folder, name } = reserved?.folder !== undefined ? reserved : await placeFile(ctx, settings, { job, asset, provider });
  const file = { rootId: await driveRootId(ctx, settings), folder, name, mime: asset.mime_type, size: asset.size_bytes };
  const session = await openDriveUpload(ctx.base44, file, { fileId: reserved?.key, origin: ctx.browserOrigin });
  const original = { provider, key: session.fileId, folder, name, size: asset.size_bytes, mime: asset.mime_type, status: 'pending' };
  await ctx.db.MediaAsset.update(asset.id, { objects: { ...(asset.objects || {}), original } });
  return { method: 'drive', key: session.fileId, upload_url: session.uploadUrl };
}

export async function beginUploads(ctx: MediaContext, body: any) {
  const requested = Array.isArray(body?.items) ? body.items.slice(0, MEDIA_LIMITS.batch) : [];
  if (!requested.length) throw mediaError('Choose at least one photo.');
  const jobs = await loadJobs(ctx, requested.map((item: any) => item?.work_order_id));
  const settings = await loadMediaSettings(ctx);

  const results = new Map<string, any>();
  const accepted: any[] = [];
  for (const raw of requested) {
    const operation_id = String(raw?.operation_id || '');
    try {
      const job = jobs.get(String(raw?.work_order_id || ''));
      if (!job || job.deleted) throw mediaError('That job could not be found.', 404);
      accepted.push({ job, fields: cleanUpload(raw) });
    } catch (error: any) {
      results.set(operation_id, { operation_id, state: 'refused', error: error.message, status: error.status || 400 });
    }
  }

  const operations = accepted.map(({ fields }) => fields.operation_id);
  const known = accepted.length ? await ctx.db.MediaAsset.filter({
    company_id: ctx.companyId,
    $or: [
      { operation_id: { $in: operations } },
      { status: 'ready', checksum: { $in: accepted.map(({ fields }) => fields.checksum) }, work_order_id: { $in: accepted.map(({ job }) => job.id) } },
    ],
  }, 'created_date', 200) : [];

  const assets = new Map<string, any>();
  for (const row of known) if (operations.includes(row.operation_id) && !assets.has(row.operation_id)) assets.set(row.operation_id, row);
  const fresh: any[] = [];
  for (const { job, fields } of accepted) {
    if (assets.has(fields.operation_id)) continue;
    const same = known.find((row: any) => row.status === 'ready' && row.checksum === fields.checksum && row.work_order_id === job.id);
    if (same) {
      results.set(fields.operation_id, { operation_id: fields.operation_id, state: 'duplicate', asset: await withThumb(ctx, same) });
      continue;
    }
    fresh.push({
      ...fields, ...jobStamp(job), company_id: ctx.companyId, status: 'uploading', objects: {}, annotation_version: 0, annotated: false,
      uploaded_by_email: String(ctx.user.email).toLowerCase(), uploaded_by_name: String(ctx.user.full_name || ctx.user.email),
    });
  }

  if (fresh.length) {
    await ctx.db.MediaAsset.bulkCreate(fresh);
    // Two devices replaying the same upload can both create a row; the oldest
    // one wins and the extra empty row is removed.
    const rows = await ctx.db.MediaAsset.filter({ company_id: ctx.companyId, operation_id: { $in: fresh.map((row) => row.operation_id) } }, 'created_date', 200);
    for (const row of rows) {
      if (!assets.has(row.operation_id)) assets.set(row.operation_id, row);
      else if (row.status === 'uploading') await ctx.db.MediaAsset.delete(row.id);
    }
  }

  for (const { job, fields } of accepted) {
    const { operation_id } = fields;
    if (results.has(operation_id)) continue;
    const asset = assets.get(operation_id);
    try {
      if (!asset) throw mediaError('The upload could not be reserved. Try again.', 503);
      const missing = ['preview', 'thumb'].filter((part) => !storedPart(asset, part));
      results.set(operation_id, storedPart(asset, 'original')
        ? { operation_id, media_id: asset.id, state: missing.length ? 'finish' : 'done', missing, asset: await withThumb(ctx, asset) }
        : { operation_id, media_id: asset.id, state: 'upload', missing, original: await openOriginal(ctx, settings, job, asset) });
    } catch (error: any) {
      results.set(operation_id, { operation_id, state: 'refused', error: error.message, status: error.status || 500 });
    }
  }
  return { items: requested.map((raw: any) => results.get(String(raw?.operation_id || ''))).filter(Boolean) };
}

// Opens the stored file and reads its first bytes: proof that it exists, is the
// expected size, and is really a photo or video.
async function confirmAppFile(ctx: MediaContext, asset: any, part: string, sent: any) {
  const key = String(sent?.key || '');
  if (!key || key.length > 500) throw mediaError('The stored file is missing its reference.');
  // Uploads are named after their photo, which ties the file to this record. A
  // storage service that renames files falls back to checking nobody else uses it.
  if (!key.includes(asset.operation_id)) {
    const others = await ctx.db.MediaAsset.filter({ [`objects.${part}.key`]: key }, '-created_date', 2);
    if (others.some((row: any) => row.id !== asset.id)) throw mediaError('That file already belongs to another photo.', 409);
  }
  const link = (await signAppFiles(ctx.base44, [key])).get(key);
  if (!link) throw mediaError('The file did not arrive in storage.', 409);
  const response = await fetch(link.url, { headers: { Range: 'bytes=0-31' }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok || !response.body) throw mediaError('The file did not arrive in storage.', 409);
  const reader = response.body.getReader();
  const { value } = await reader.read();
  await reader.cancel().catch(() => {});
  const size = Number(response.headers.get('content-range')?.split('/')[1] || (response.status === 200 ? response.headers.get('content-length') : 0)) || 0;
  const expected = part === 'original' ? asset.size_bytes : Number(sent?.size) || 0;
  if (size && expected && size !== expected) throw mediaError('The stored file is incomplete.', 409);
  if (part !== 'original' && (size || expected) > MEDIA_LIMITS.derivative_bytes) throw mediaError('That preview is too large.', 413);
  const mime = sniffMediaType(value || new Uint8Array());
  const kind = part === 'original' ? asset.kind : 'photo';
  if (mediaTypeOf('', mime)?.kind !== kind) throw mediaError(`${asset.file_name} is not a readable ${kind}.`, 415);
  return { provider: 'app', key, size: size || expected, mime };
}

async function confirmPart(ctx: MediaContext, asset: any, part: string, sent: any) {
  const now = new Date().toISOString();
  const reserved = asset.objects?.[part];
  if (part === 'original' && reserved?.provider === 'google_drive') {
    const file = await readDriveFile(ctx.base44, reserved.key);
    if (!file) throw mediaError('The file did not arrive in Google Drive.', 409);
    if (file.size !== asset.size_bytes || file.checksum !== asset.checksum) throw mediaError('The Google Drive copy does not match the original.', 409);
    return { ...reserved, status: 'stored', checksum: file.checksum, stored_at: now, verified_at: now };
  }
  const file = await confirmAppFile(ctx, asset, part, sent);
  const size = { width: Number(sent?.width) || undefined, height: Number(sent?.height) || undefined };
  return { ...file, ...size, status: 'stored', stored_at: now, verified_at: now };
}

export async function confirmParts(ctx: MediaContext, asset: any, sent: any, allowed: string[]) {
  const names = allowed.filter((part) => sent?.[part]);
  const settled = await Promise.allSettled(names.map((part) => confirmPart(ctx, asset, part, sent[part])));
  const objects: any = {};
  const problems: Record<string, any> = {};
  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') objects[names[index]] = result.value;
    else problems[names[index]] = result.reason;
  });
  return { objects, problems };
}

export async function completeUpload(ctx: MediaContext, body: any) {
  const asset = await requireAsset(ctx, body?.media_id);
  if (asset.operation_id !== String(body?.operation_id || '')) throw mediaError('That upload does not match this photo.', 409);
  if (asset.status === 'deleted') throw mediaError('This photo was deleted.', 409);
  const wanted = MEDIA_PARTS.filter((part) => !EDITED_PARTS.includes(part) && !storedPart(asset, part));
  const { objects, problems } = await confirmParts(ctx, asset, body?.parts, wanted);
  const alreadyStored = storedPart(asset, 'original');
  if (!alreadyStored && !objects.original) throw problems.original || mediaError('The original has not been stored yet.', 409);

  let current = asset;
  if (Object.keys(objects).length) {
    // Set only the parts confirmed here, so a slower request can never erase
    // a part another one just recorded.
    const values: any = Object.fromEntries(Object.entries(objects).map(([part, object]) => [`objects.${part}`, object]));
    if (!alreadyStored) Object.assign(values, { status: 'ready', uploaded_at: new Date().toISOString() });
    await ctx.db.MediaAsset.updateMany({ id: asset.id, company_id: ctx.companyId }, { $set: values });
    current = await ctx.db.MediaAsset.get(asset.id);
  }
  if (!alreadyStored) ctx.defer(startCopies(ctx, current));
  return { asset: await withThumb(ctx, current), missing: ['preview', 'thumb'].filter((part) => !storedPart(current, part)) };
}

async function startCopies(ctx: MediaContext, asset: any) {
  const [settings, job] = await Promise.all([loadMediaSettings(ctx), requireJob(ctx, asset.work_order_id)]);
  const { copy_to } = routeFor(ctx, settings, job, categoryOf(asset.kind));
  if (!copy_to) return;
  await runTransfer(ctx, await queueCopy(ctx, settings, job, asset, copy_to));
  await advanceTransfers(ctx, 2);
}