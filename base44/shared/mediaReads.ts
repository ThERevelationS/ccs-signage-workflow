// Gallery reads. Every query is company-scoped and paged on the server, and
// each page carries its own tile links so a tile never asks for its own.
import { loadJobs, MediaContext, requireAsset, requireJob } from './mediaContext.ts';
import { mediaQuery } from './mediaFind.ts';
import { linkParts, MediaLink } from './mediaLinks.ts';
import { buildMediaQuery, describeJob, MEDIA_LIMITS, MEDIA_PARTS, mediaError, publicAsset, STORAGE_PROVIDERS } from './mediaModel.ts';
import { loadMediaSettings, routeFor } from './mediaSettings.ts';
import { readDriveBytes, streamDrivePreview } from './mediaStorageDrive.ts';

// A marked-up photo shows its marked-up version wherever one is stored.
const shownPart = (asset: any, base: 'thumb' | 'preview') =>
  asset?.annotated && asset?.objects?.[`edited_${base}`]?.status === 'stored' ? `edited_${base}` : base;
const tileObject = (asset: any) => asset?.objects?.[shownPart(asset, 'thumb')];
const tileStored = (asset: any) => tileObject(asset)?.status === 'stored';
// Google Drive can draw any original it keeps, so those always have a picture.
const drawnByDrive = (asset: any) => asset?.objects?.original?.provider === 'google_drive' && asset.objects.original.status === 'stored';

async function tileLinks(ctx: MediaContext, assets: any[]): Promise<Record<string, MediaLink>> {
  const inApp = assets.filter((asset) => tileObject(asset)?.provider === 'app');
  const edited = inApp.filter((asset) => shownPart(asset, 'thumb') === 'edited_thumb');
  const plain = inApp.filter((asset) => !edited.includes(asset));
  return { ...await linkParts(ctx, plain, 'thumb'), ...await linkParts(ctx, edited, 'edited_thumb') };
}

// How many tasks, or checklist answers, each photo is on. The viewer only asks
// for them when there are some.
async function linkCounts(ctx: MediaContext, links: any, assets: any[]): Promise<Record<string, number>> {
  if (!assets.length) return {};
  const { rows } = await links.aggregate({ query: { company_id: ctx.companyId, media_id: { $in: assets.map((asset) => asset.id) } }, groupBy: 'media_id' });
  return Object.fromEntries((rows || []).map((row: any) => [row.media_id, row.count]));
}

// Tiles kept in Google Drive carry no link here; the browser collects those
// through getTiles, several at a time.
export async function publicWithTiles(ctx: MediaContext, assets: any[]) {
  const [links, tasks, answers] = await Promise.all([
    tileLinks(ctx, assets), linkCounts(ctx, ctx.db.MediaTaskLink, assets), linkCounts(ctx, ctx.db.MediaChecklistLink, assets),
  ]);
  return assets.map((asset) => ({
    ...publicAsset(asset, links[asset.id] ? { thumb: links[asset.id] } : {}),
    has_tile: tileStored(asset) || drawnByDrive(asset),
    task_links: tasks[asset.id] || 0,
    checklist_links: answers[asset.id] || 0,
  }));
}

async function driveTile(ctx: MediaContext, asset: any) {
  if (tileStored(asset)) return readDriveBytes(ctx.base44, tileObject(asset).key);
  const picture = await streamDrivePreview(ctx.base44, asset.objects.original.key, 480);
  return picture?.ok ? new Uint8Array(await picture.arrayBuffer()) : null;
}

function toBase64(bytes: Uint8Array) {
  let text = '';
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(text);
}

export async function getTiles(ctx: MediaContext, body: any) {
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).slice(0, MEDIA_LIMITS.tiles);
  if (!ids.length) throw mediaError('Nothing to open.');
  const page = await ctx.db.MediaAsset.filter({ id: { $in: ids }, company_id: ctx.companyId }, { limit: ids.length, fields: ['id', 'company_id', 'annotated', 'objects'] });
  const tiles: Record<string, any> = await tileLinks(ctx, page.items);
  const waiting = page.items.filter((asset: any) => (tileStored(asset) ? tileObject(asset).provider === 'google_drive' : drawnByDrive(asset)));
  await Promise.all(Array.from({ length: Math.min(8, waiting.length) }, async () => {
    for (let asset = waiting.shift(); asset; asset = waiting.shift()) {
      const bytes = await driveTile(ctx, asset).catch(() => null);
      if (bytes) tiles[asset.id] = { data: toBase64(bytes), mime: 'image/jpeg' };
    }
  }));
  return { tiles };
}

export async function bootstrap(ctx: MediaContext) {
  const [settings, brand] = await Promise.all([
    loadMediaSettings(ctx),
    ctx.companyId === ctx.defaultCompanyId ? ctx.db.QuoteDefaults.list('-created_date', 1) : [],
  ]);
  const route = routeFor(ctx, settings, { id: '', customer_id: '' }, 'photo_original');
  return {
    can: ctx.can,
    company: { name: ctx.companyName, logo_url: String(brand?.[0]?.company_logo_url || '') },
    tags: settings.tags.filter((tag: any) => !tag.archived).map((tag: any) => tag.name),
    tag_library: settings.tags,
    capture: settings.capture,
    limits: MEDIA_LIMITS,
    storage: { photos: STORAGE_PROVIDERS[route.provider].label },
  };
}

const FEED_FIELDS = [
  'id', 'company_id', 'work_order_id', 'customer_id', 'client_name', 'job_title', 'job_ref', 'stage', 'kind', 'status', 'file_name', 'file_ext',
  'mime_type', 'size_bytes', 'width', 'height', 'duration_seconds', 'captured_at', 'captured_day', 'captured_time', 'captured_source',
  'uploaded_at', 'uploaded_by_email', 'uploaded_by_name', 'gps_lat', 'gps_lng', 'gps_accuracy_m', 'gps_source', 'tags', 'description', 'objects',
  'annotated', 'annotation_version', 'edited_at', 'edited_by_name', 'deleted_at', 'deleted_by',
];

export async function listMedia(ctx: MediaContext, body: any) {
  const limit = Math.min(Math.max(Number(body?.limit) || 48, 1), MEDIA_LIMITS.page);
  const cursor = String(body?.cursor || '');
  const query = await mediaQuery(ctx, body?.filters);
  const job = query.work_order_id && !cursor ? await requireJob(ctx, query.work_order_id) : null;
  const sort = body?.oldest_first === true ? 'captured_at' : '-captured_at';
  // A cursor already carries the original query, so only the page size is sent.
  const [page, total] = await Promise.all([
    ctx.db.MediaAsset.filter(query, cursor ? { limit, cursor } : { sort, limit, fields: FEED_FIELDS }),
    cursor ? null : ctx.db.MediaAsset.count(query),
  ]);
  const rows = (page.items || []).filter((row: any) => row.company_id === ctx.companyId);
  return {
    items: await publicWithTiles(ctx, rows),
    next_cursor: page.next_cursor,
    has_more: page.has_more,
    ...(total === null ? {} : { total }),
    ...(job ? { job: { id: job.id, ...describeJob(job) } } : {}),
  };
}

export async function listMediaIds(ctx: MediaContext, body: any) {
  const query = await mediaQuery(ctx, body?.filters);
  const page = await ctx.db.MediaAsset.filter(query, { sort: '-captured_at', limit: MEDIA_LIMITS.ids, fields: ['id'] });
  return { ids: page.items.map((row: any) => row.id), truncated: page.has_more };
}

// People who actually have photos in this gallery, for the filter menu.
export async function listPeople(ctx: MediaContext, body: any) {
  const query = buildMediaQuery(ctx.companyId, body?.work_order_id ? { work_order_id: body.work_order_id } : {});
  const { rows } = await ctx.db.MediaAsset.aggregate({ query, groupBy: ['uploaded_by_email', 'uploaded_by_name'] });
  const people = new Map<string, any>();
  for (const row of rows || []) {
    const known = people.get(row.uploaded_by_email);
    people.set(row.uploaded_by_email, { email: row.uploaded_by_email, name: row.uploaded_by_name || row.uploaded_by_email, count: (known?.count || 0) + row.count });
  }
  return { people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function getMedia(ctx: MediaContext, body: any) {
  const asset = await requireAsset(ctx, body?.media_id);
  const [item] = await publicWithTiles(ctx, [asset]);
  const job = (await loadJobs(ctx, [asset.work_order_id])).get(asset.work_order_id);
  return { asset: item, job: job ? { id: job.id, ...describeJob(job) } : null };
}

// 'shown' is what the viewer displays. 'marked' is the best file to hand out:
// the marked-up copy when a photo has one, otherwise its original.
function choosePart(asset: any, part: string) {
  const shown = asset.kind === 'video' ? 'original' : shownPart(asset, 'preview');
  if (part === 'marked') return shown === 'edited_preview' ? shown : 'original';
  return part === 'shown' ? shown : part;
}

// Links for several photos at once, by purpose or by the name of a stored part.
export async function getLinks(ctx: MediaContext, body: any) {
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).slice(0, 100);
  const part = String(body?.part || 'shown');
  if (!ids.length || !['shown', 'marked', ...MEDIA_PARTS].includes(part)) throw mediaError('Nothing to open.');
  const page = await ctx.db.MediaAsset.filter({ id: { $in: ids }, company_id: ctx.companyId }, { limit: ids.length });
  const groups = new Map<string, any[]>();
  for (const asset of page.items) {
    const chosen = choosePart(asset, part);
    // Some originals never got a preview of their own (a phone format the
    // uploading browser couldn't draw, for example).
    const usable = asset.objects?.[chosen]?.status === 'stored' ? chosen : 'drive_preview';
    groups.set(usable, [...(groups.get(usable) || []), asset]);
  }
  const links: Record<string, any> = {};
  for (const [name, assets] of groups) {
    const found = await linkParts(ctx, assets, name);
    for (const asset of assets) {
      if (!found[asset.id]) continue;
      const size = asset.objects?.[name]?.size || 0;
      links[asset.id] = { ...found[asset.id], part: name, name: asset.file_name, size, captured_at: asset.captured_at };
    }
  }
  return { links };
}

export async function jobSummary(ctx: MediaContext, body: any) {
  const job = await requireJob(ctx, body?.work_order_id);
  const query = buildMediaQuery(ctx.companyId, { work_order_id: job.id });
  const [page, total] = await Promise.all([
    ctx.db.MediaAsset.filter(query, { sort: '-captured_at', limit: 8, fields: FEED_FIELDS }),
    ctx.db.MediaAsset.count(query),
  ]);
  return { job: { id: job.id, ...describeJob(job) }, total, items: await publicWithTiles(ctx, page.items) };
}