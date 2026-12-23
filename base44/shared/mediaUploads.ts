// Upload lifecycle. The browser sends file bytes straight to storage; these
// steps reserve the record, confirm the files really arrived, and only then
// make the photo visible. Repeating any step is safe.
import { jobStamp, loadJobs, MediaContext } from './mediaContext.ts';
import { signAppFiles } from './mediaLinks.ts';
import { categoryOf, cleanUpload, isPdf, MEDIA_LIMITS, mediaError, mediaTypeOf, sniffMediaType } from './mediaModel.ts';
import { publicWithTiles } from './mediaReads.ts';
import { driveRootId, loadMediaSettings, placeFile, routeFor } from './mediaSettings.ts';
import { deleteDriveFile, openDriveUpload, readDriveBytes, readDriveFile } from './mediaStorageDrive.ts';
import { attachStored } from './mediaTasks.ts';
import { advanceTransfers, queueCopy, runTransfer } from './mediaTransfers.ts';

const BASE_PARTS = ['original', 'preview', 'thumb'];
const storedPart = (asset: any, part: string) => asset?.objects?.[part]?.status === 'stored';

// Tells the browser where one part goes: private app storage, or a one-file
// Google Drive session.
async function openPart(ctx: MediaContext, settings: any, job: any, asset: any, part: string, provider: string, rootId: string, reserved: any) {
  if (provider !== 'google_drive') return { target: { method: 'app' } };
  if (reserved?.key && await readDriveFile(ctx.base44, reserved.key)) {
    return { target: { method: 'drive', key: reserved.key, already_sent: true } };
  }
  const { folder, name } = reserved?.key ? reserved : await placeFile(ctx, settings, { job, asset, provider, part });
  const mime = part === 'original' ? asset.mime_type : 'image/jpeg';
  const size = part === 'original' ? asset.size_bytes : 0;
  const file = { rootId, folder, name, mime, size, mediaId: asset.id, part };
  const session = await openDriveUpload(ctx.base44, file, { fileId: reserved?.key, origin: ctx.browserOrigin });
  return {
    target: { method: 'drive', key: session.fileId, upload_url: session.uploadUrl },
    reserve: { provider, key: session.fileId, folder, name, size, mime, status: 'pending' },
  };
}

// Opens several parts of one photo. Reservations are remembered on its record in
// `holder`, so a repeated upload reuses the same files. Markup copies have none,
// because the copy already on the photo must stay until the new one is saved.
export async function openParts(ctx: MediaContext, settings: any, job: any, asset: any, parts: string[], holder: any = ctx.db.MediaAsset) {
  const plans = parts.map((part) => {
    const reserved = holder ? asset.objects?.[part] : null;
    const category = part === 'original' ? categoryOf(asset.kind) : 'preview';
    return { part, reserved, provider: reserved?.provider || routeFor(ctx, settings, job, category).provider };
  });
  const rootId = plans.some((plan) => plan.provider === 'google_drive') ? await driveRootId(ctx, settings) : '';
  const opened = await Promise.all(plans.map((plan) => openPart(ctx, settings, job, asset, plan.part, plan.provider, rootId, plan.reserved)));
  const targets: Record<string, any> = {};
  const reservations: Record<string, any> = {};
  opened.forEach((result: any, index) => {
    targets[plans[index].part] = result.target;
    if (holder && result.reserve) reservations[`objects.${plans[index].part}`] = result.reserve;
  });
  if (Object.keys(reservations).length) {
    await holder.updateMany({ id: asset.id, company_id: ctx.companyId }, { $set: reservations });
  }
  return targets;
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
      const parts = BASE_PARTS.filter((part) => part === 'original' || !Array.isArray(raw?.parts) || raw.parts.includes(part));
      accepted.push({ job, parts, fields: cleanUpload(raw) });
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
      const [asset] = await publicWithTiles(ctx, [same]);
      results.set(fields.operation_id, { operation_id: fields.operation_id, media_id: same.id, state: 'duplicate', asset });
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

  for (const { job, parts, fields } of accepted) {
    const { operation_id } = fields;
    if (results.has(operation_id)) continue;
    const asset = assets.get(operation_id);
    try {
      if (!asset) throw mediaError('The upload could not be reserved. Try again.', 503);
      const missing = parts.filter((part: string) => !storedPart(asset, part));
      const targets = await openParts(ctx, settings, job, asset, missing);
      const [stored] = storedPart(asset, 'original') ? await publicWithTiles(ctx, [asset]) : [];
      results.set(operation_id, { operation_id, media_id: asset.id, state: missing.length ? 'upload' : 'done', targets, asset: stored });
    } catch (error: any) {
      results.set(operation_id, { operation_id, media_id: asset?.id, state: 'refused', error: error.message, status: error.status || 500, code: error.code });
    }
  }
  // A photo that was already here still belongs on the task it was sent from.
  const here = requested.map((raw: any) => ({ result: results.get(String(raw?.operation_id || '')), task: raw?.task })).filter(({ result, task }: any) => task && result?.asset);
  const problems = await attachStored(ctx, here.map(({ result, task }: any) => ({ media_id: result.media_id, task })));
  for (const { result } of here) result.task_error = problems.get(result.media_id);
  return { items: requested.map((raw: any) => results.get(String(raw?.operation_id || ''))).filter(Boolean) };
}

function checkContents(asset: any, part: string, firstBytes: Uint8Array | null) {
  const bytes = firstBytes || new Uint8Array();
  if (asset.kind === 'report') {
    if (!isPdf(bytes)) throw mediaError('The stored file is not a PDF.', 415);
    return asset.mime_type;
  }
  const mime = sniffMediaType(bytes);
  const kind = part === 'original' ? asset.kind : 'photo';
  if (mediaTypeOf('', mime)?.kind !== kind) throw mediaError(`${asset.file_name} is not a readable ${kind}.`, 415);
  return mime;
}

// Opens the stored file and reads its first bytes: proof that it exists, is the
// expected size, and is really a photo or video.
async function confirmAppFile(ctx: MediaContext, asset: any, part: string, sent: any) {
  const key = String(sent?.key || '');
  if (!key || key.length > 500) throw mediaError('The stored file is missing its reference.');
  // Uploads are named after their photo, which ties the file to this record. A
  // storage service that renames files falls back to checking nobody else uses it.
  if (!key.includes(asset.operation_id)) {
    const others = await ctx.db[asset.kind === 'report' ? 'PhotoReportFile' : 'MediaAsset'].filter({ [`objects.${part}.key`]: key }, '-created_date', 2);
    if (others.some((row: any) => row.id !== asset.id)) throw mediaError('That file already belongs to another record.', 409);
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
  return { provider: 'app', key, size: size || expected, mime: checkContents(asset, part, value || null) };
}

async function confirmDriveFile(ctx: MediaContext, asset: any, part: string, reserved: any) {
  const file = await readDriveFile(ctx.base44, reserved.key);
  if (!file || file.mediaId !== asset.id || file.part !== part) throw mediaError('The file did not arrive in Google Drive.', 409);
  if (part === 'original' && (file.size !== asset.size_bytes || file.checksum !== asset.checksum)) {
    throw mediaError('The Google Drive copy does not match the original.', 409);
  }
  const mime = checkContents(asset, part, await readDriveBytes(ctx.base44, reserved.key, 'bytes=0-31'));
  return { ...reserved, provider: 'google_drive', size: file.size, checksum: file.checksum, mime };
}

async function confirmPart(ctx: MediaContext, asset: any, part: string, sent: any) {
  const now = new Date().toISOString();
  const reserved = BASE_PARTS.includes(part) ? asset.objects?.[part] : null;
  const inDrive = reserved?.provider === 'google_drive' ? reserved : sent?.method === 'drive' ? { key: String(sent.key || '') } : null;
  const file = inDrive ? await confirmDriveFile(ctx, asset, part, inDrive) : await confirmAppFile(ctx, asset, part, sent);
  if (part !== 'original' && file.size > MEDIA_LIMITS.derivative_bytes) throw mediaError('That preview is too large.', 413);
  const shape = { width: Number(sent?.width) || undefined, height: Number(sent?.height) || undefined };
  return { ...file, ...shape, status: 'stored', stored_at: now, verified_at: now };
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

async function finishUpload(ctx: MediaContext, asset: any, item: any) {
  if (!asset) throw mediaError('That photo could not be found.', 404);
  if (asset.operation_id !== String(item?.operation_id || '')) throw mediaError('That upload does not match this photo.', 409);
  if (asset.status === 'deleted') throw mediaError('This photo was deleted.', 409);
  const { objects, problems } = await confirmParts(ctx, asset, item?.parts, BASE_PARTS.filter((part) => !storedPart(asset, part)));
  const first = !storedPart(asset, 'original');
  if (first && !objects.original) throw problems.original || mediaError('The original has not been stored yet.', 409);
  if (!Object.keys(objects).length) return { asset, first: false };
  const became = first ? { status: 'ready', uploaded_at: new Date().toISOString() } : {};
  // Set only the parts confirmed here, so a slower request can never erase a
  // part another one just recorded.
  const values = { ...Object.fromEntries(Object.entries(objects).map(([part, object]) => [`objects.${part}`, object])), ...became };
  await ctx.db.MediaAsset.updateMany({ id: asset.id, company_id: ctx.companyId }, { $set: values });
  return { asset: { ...asset, ...became, objects: { ...(asset.objects || {}), ...objects } }, first };
}

export async function completeUploads(ctx: MediaContext, body: any) {
  const sent = (Array.isArray(body?.items) ? body.items : []).slice(0, MEDIA_LIMITS.batch);
  const ids = sent.map((item: any) => String(item?.media_id || '')).filter((id: string) => /^[\w-]{6,64}$/.test(id));
  if (!ids.length) throw mediaError('There is nothing to finish.');
  const page = await ctx.db.MediaAsset.filter({ id: { $in: ids }, company_id: ctx.companyId }, { limit: ids.length });
  const rows = new Map<string, any>(page.items.map((row: any) => [row.id, row]));
  const outcomes = await Promise.all(sent.map((item: any) =>
    finishUpload(ctx, rows.get(String(item?.media_id || '')), item).catch((error: any) => ({ error }))));
  const finished = outcomes.filter((outcome: any) => outcome.asset);
  const problems = await attachStored(ctx, sent.map((item: any, index: number) => ({ media_id: (outcomes[index] as any).asset?.id, task: item?.task })).filter(({ media_id, task }: any) => media_id && task));
  const shown = new Map((await publicWithTiles(ctx, finished.map((outcome: any) => outcome.asset))).map((asset: any) => [asset.id, asset]));
  const originals = finished.filter((outcome: any) => outcome.first).map((outcome: any) => outcome.asset);
  if (originals.length) ctx.defer(startCopies(ctx, originals).then(() => clearAbandoned(ctx)));
  return {
    items: sent.map((item: any, index: number) => {
      const { asset, error } = outcomes[index] as any;
      if (error) return { operation_id: item?.operation_id, error: String(error.message), status: error.status || 500, code: error.code };
      return { operation_id: item?.operation_id, asset: shown.get(asset.id), missing: BASE_PARTS.filter((part) => !storedPart(asset, part)), task_error: problems.get(asset.id) };
    }),
  };
}

// Clears an upload that never became a photo, along with anything that already
// reached Google Drive. If it finished in the meantime, it is left alone.
async function discardUpload(ctx: MediaContext, asset: any) {
  await ctx.db.MediaAsset.deleteMany({ id: asset.id, company_id: ctx.companyId, status: 'uploading' });
  if (await ctx.db.MediaAsset.count({ id: asset.id })) return;
  const sent = Object.values(asset.objects || {}).filter((object: any) => object?.provider === 'google_drive' && object.key) as any[];
  await Promise.all(sent.map((object) => deleteDriveFile(ctx.base44, object.key)));
}

export async function cancelUploads(ctx: MediaContext, body: any) {
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).filter((id: string) => /^[\w-]{6,64}$/.test(id)).slice(0, MEDIA_LIMITS.batch);
  if (!ids.length) return { ok: true };
  const mine = { company_id: ctx.companyId, status: 'uploading', uploaded_by_email: String(ctx.user.email).toLowerCase() };
  const page = await ctx.db.MediaAsset.filter({ id: { $in: ids }, ...mine }, { limit: ids.length });
  for (const asset of page.items) await discardUpload(ctx, asset);
  return { ok: true };
}

const ABANDONED_MS = 7 * 86_400_000;
let nextClearing = 0;

// A closed tab or a dead phone can leave an upload half done. Those are cleared
// after a week, checked at most every few hours.
async function clearAbandoned(ctx: MediaContext) {
  if (Date.now() < nextClearing) return;
  nextClearing = Date.now() + 6 * 3_600_000;
  const before = new Date(Date.now() - ABANDONED_MS).toISOString();
  const page = await ctx.db.MediaAsset.filter({ company_id: ctx.companyId, status: 'uploading', created_date: { $lt: before } }, { limit: 20 });
  for (const asset of page.items) await discardUpload(ctx, asset);
}

async function startCopies(ctx: MediaContext, assets: any[]) {
  const [settings, jobs] = await Promise.all([loadMediaSettings(ctx), loadJobs(ctx, assets.map((asset) => asset.work_order_id))]);
  let queued = false;
  for (const asset of assets) {
    const job = jobs.get(asset.work_order_id);
    const { copy_to } = job ? routeFor(ctx, settings, job, categoryOf(asset.kind)) : { copy_to: '' };
    if (!copy_to) continue;
    await runTransfer(ctx, await queueCopy(ctx, settings, job, asset, copy_to));
    queued = true;
  }
  if (queued) await advanceTransfers(ctx, 2);
}