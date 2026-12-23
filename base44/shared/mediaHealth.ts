// What is known about photo storage right now. Only counts and states that are
// really recorded; anything the app can't see is left out rather than guessed.
import type { MediaContext } from './mediaContext.ts';
import { MEDIA_LIMITS, mediaError, STORAGE_PROVIDERS } from './mediaModel.ts';
import { loadMediaSettings, providerAllowed, routeFor } from './mediaSettings.ts';
import { driveAccount } from './mediaStorageDrive.ts';
import { serverStatus } from './mediaStorageServer.ts';

const STUCK_MS = 60 * 60_000;
const anyJob = { id: '', customer_id: '' };

export async function storageHealth(ctx: MediaContext) {
  if (!ctx.can.manage_templates) throw mediaError('Only managers can see storage health.', 403);
  const mine = { company_id: ctx.companyId };
  const [settings, stored, reports, stuck, copies, failed, drive, server] = await Promise.all([
    loadMediaSettings(ctx, true),
    ctx.db.MediaAsset.aggregate({ query: { ...mine, status: 'ready' }, groupBy: 'kind', sum: ['size_bytes'] }),
    ctx.db.PhotoReportFile.aggregate({ query: { ...mine, status: 'ready' }, groupBy: 'status', sum: ['size_bytes'] }),
    ctx.db.MediaAsset.filter({ ...mine, status: 'uploading', created_date: { $lt: new Date(Date.now() - STUCK_MS).toISOString() } }, { sort: '-created_date', limit: 20, fields: ['id', 'file_name', 'client_name', 'uploaded_by_name', 'created_date'] }),
    ctx.db.MediaTransfer.aggregate({ query: mine, groupBy: 'status' }),
    ctx.db.MediaTransfer.filter({ ...mine, status: 'failed' }, { sort: '-updated_date', limit: 20, fields: ['id', 'file_name', 'provider', 'attempts', 'last_error', 'updated_date'] }),
    providerAllowed(ctx, 'google_drive') ? driveAccount(ctx.base44).catch(() => null) : null,
    providerAllowed(ctx, 'shop_server') ? serverStatus(ctx.db) : null,
  ]);
  const route = routeFor(ctx, settings, anyJob, 'photo_original');
  const inUse = new Set<string>(settings.storage.rules.flatMap((rule: any) => [rule.provider, rule.copy_to]).filter(Boolean));
  inUse.add(route.provider);
  const states: Record<string, any> = {
    app: { connected: true },
    google_drive: { connected: Boolean(drive), account: drive?.account || '', used_bytes: drive?.used_bytes || 0, limit_bytes: drive?.limit_bytes || 0 },
    shop_server: { connected: Boolean(server?.online && server.roots.length), online: server?.online === true, last_seen_ms: server?.last_seen_ms || 0, folders: server?.roots?.length || 0 },
  };
  const counts = Object.fromEntries((copies.rows || []).map((row: any) => [row.status, row.count]));
  return {
    checked_at: new Date().toISOString(),
    stored: [...(stored.rows || []), ...(reports.rows || []).map((row: any) => ({ ...row, kind: 'report' }))].map((row: any) => ({ kind: row.kind, count: row.count, bytes: row.sum_size_bytes || 0 })),
    providers: Object.entries(STORAGE_PROVIDERS).filter(([key]) => providerAllowed(ctx, key)).map(([key, { label }]) => ({ key, label, in_use: inUse.has(key), ...states[key] })),
    route: { photos: STORAGE_PROVIDERS[route.provider].label, copy: route.copy_to ? STORAGE_PROVIDERS[route.copy_to].label : '' },
    limits: { photo_bytes: MEDIA_LIMITS.photo_bytes, video_bytes: MEDIA_LIMITS.video_bytes },
    unfinished: stuck.items,
    copies: { verified: counts.verified || 0, waiting: (counts.queued || 0) + (counts.copying || 0), failed: counts.failed || 0, problems: failed.items },
    can_manage: ctx.can.manage_storage,
  };
}