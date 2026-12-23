// What a customer may see of the photos: approved galleries of their own jobs.
// Everything is checked again on every request, so a photo that was moved or
// deleted, or a job that changed hands, is gone from here at once. Only the
// fields named below leave the server.
import { linkParts } from './mediaLinks.ts';
import { list, readAll, unique } from './readAll.ts';

const ofCustomer = (customerId: string) => ({ customer_id: customerId, status: 'approved' });

async function usable(db: any, customerId: string, extra: any = {}) {
  if (!customerId) return [];
  const rows = await readAll(db.CustomerGallery, { ...ofCustomer(customerId), ...extra });
  if (!rows.length) return [];
  const jobs = await readAll(db.WorkOrder, { id: { $in: unique(rows.map((row) => row.work_order_id)) }, customer_id: customerId, deleted: { $ne: true } }, ['id']);
  const known = new Set(jobs.map((job) => job.id));
  return rows.filter((row) => known.has(row.work_order_id));
}

const photosOf = async (db: any, rows: any[], pick: (row: any) => string[]) => {
  const ids = unique(rows.flatMap(pick));
  const assets = ids.length ? await readAll(db.MediaAsset, { id: { $in: ids }, status: 'ready', kind: 'photo' }) : [];
  return new Map(assets.filter((asset) => asset.objects?.preview?.status === 'stored').map((asset) => [asset.id, asset]));
};
const belongs = (asset: any, row: any) => asset && asset.company_id === row.company_id && asset.work_order_id === row.work_order_id;

const view = (row: any, count: number, cover = '') => ({
  id: row.id, title: String(row.title || ''), message: String(row.message || ''), work_order_id: row.work_order_id, estimate_id: String(row.estimate_id || ''), shared_at: String(row.approved_at || ''), count, cover,
});

export async function portalGalleries(ctx: { base44: any; appUrl: string }, customerId: string) {
  const db = ctx.base44.asServiceRole.entities;
  const rows = await usable(db, customerId);
  const assets = await photosOf(db, rows, (row) => list(row.media_ids));
  const mine = rows.map((row) => ({ row, photos: list(row.media_ids).map((id) => assets.get(id)).filter((asset) => belongs(asset, row)) })).filter(({ photos }) => photos.length);
  const covers = await linkParts(ctx, mine.map(({ photos }) => photos[0]), 'preview');
  return mine.sort((a, b) => String(b.row.approved_at).localeCompare(String(a.row.approved_at))).map(({ row, photos }) => view(row, photos.length, covers[photos[0].id]?.url || ''));
}

export async function portalGallery(ctx: { base44: any; appUrl: string }, customerId: string, galleryId: string) {
  const db = ctx.base44.asServiceRole.entities;
  const [row] = /^[\w-]{6,64}$/.test(galleryId) ? await usable(db, customerId, { id: galleryId }) : [];
  if (!row) return null;
  const assets = await photosOf(db, [row], (one) => list(one.media_ids));
  const photos = list(row.media_ids).map((id) => assets.get(id)).filter((asset) => belongs(asset, row));
  const links = await linkParts(ctx, photos, 'preview');
  return { ...view(row, photos.length), photos: photos.filter((asset) => links[asset.id]).map((asset) => ({ id: asset.id, url: links[asset.id].url, day: String(asset.captured_day || '') })) };
}