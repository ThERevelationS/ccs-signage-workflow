// Changes to photos that are already stored: captions, tags, filing under a
// different job, and the recoverable delete.
import { auditMedia, isOwnUpload, jobStamp, MediaContext, requireAsset, requireJob } from './mediaContext.ts';
import { cleanDescription, cleanTags, MEDIA_LIMITS, mediaError, publicAsset } from './mediaModel.ts';

const idList = (values: unknown) => {
  const ids = [...new Set((Array.isArray(values) ? values : []).map(String).filter((id) => /^[\w-]{6,64}$/.test(id)))];
  if (!ids.length) throw mediaError('Choose at least one photo.');
  if (ids.length > MEDIA_LIMITS.bulk) throw mediaError(`Choose up to ${MEDIA_LIMITS.bulk} photos at a time.`);
  return ids;
};

export async function updateMedia(ctx: MediaContext, body: any) {
  const asset = await requireAsset(ctx, body?.media_id);
  if (asset.status !== 'ready') throw mediaError('This photo is not available to edit.', 409);
  const patch: any = {};
  if (body?.description !== undefined) patch.description = cleanDescription(body.description);
  if (body?.tags !== undefined) patch.tags = cleanTags(body.tags);
  if (!Object.keys(patch).length) throw mediaError('Nothing to change.');
  const saved = await ctx.db.MediaAsset.update(asset.id, patch);
  if (patch.description !== undefined && patch.description !== (asset.description || '')) {
    await auditMedia(ctx, 'description_changed', `${asset.file_name} (${asset.client_name}): "${asset.description || ''}" to "${patch.description}"`);
  }
  if (patch.tags && patch.tags.join('|') !== (asset.tags || []).join('|')) {
    await auditMedia(ctx, 'tags_changed', `${asset.file_name} (${asset.client_name}): ${(asset.tags || []).join(', ') || 'none'} to ${patch.tags.join(', ') || 'none'}`);
  }
  return { asset: publicAsset(saved) };
}

export async function tagMedia(ctx: MediaContext, body: any) {
  const ids = idList(body?.ids);
  const add = cleanTags(body?.add).slice(0, 5);
  const remove = cleanTags(body?.remove).slice(0, 5);
  if (!add.length && !remove.length) throw mediaError('Choose a tag.');
  const scope = { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' };
  for (const tag of add) await ctx.db.MediaAsset.updateMany(scope, { $addToSet: { tags: tag } });
  for (const tag of remove) await ctx.db.MediaAsset.updateMany(scope, { $pull: { tags: tag } });
  await auditMedia(ctx, 'tags_changed', `${ids.length} photos: added ${add.join(', ') || 'none'}, removed ${remove.join(', ') || 'none'}`);
  return { ok: true };
}

export async function moveMedia(ctx: MediaContext, body: any) {
  const ids = idList(body?.ids);
  const job = await requireJob(ctx, body?.work_order_id);
  if (job.deleted) throw mediaError('That job was deleted.', 409);
  // Without manager access, people can only refile photos they took themselves.
  const scope: any = { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' };
  if (!ctx.can.move_any) scope.uploaded_by_email = String(ctx.user.email).toLowerCase();
  const result = await ctx.db.MediaAsset.updateMany(scope, { $set: jobStamp(job) });
  const moved = Number(result?.updated) || 0;
  if (!moved) throw mediaError('You can only move photos you added.', 403);
  await auditMedia(ctx, 'moved', `${moved} photos to ${jobStamp(job).client_name} (${job.id}): ${ids.slice(0, 40).join(', ')}`);
  return { moved, skipped: ids.length - moved };
}

export async function deleteMedia(ctx: MediaContext, body: any) {
  const ids = idList(body?.ids);
  const scope: any = { id: { $in: ids }, company_id: ctx.companyId, status: 'ready' };
  if (!ctx.can.delete_any) scope.uploaded_by_email = String(ctx.user.email).toLowerCase();
  const result = await ctx.db.MediaAsset.updateMany(scope, {
    $set: { status: 'deleted', deleted_at: new Date().toISOString(), deleted_by: String(ctx.user.full_name || ctx.user.email) },
  });
  const deleted = Number(result?.updated) || 0;
  if (!deleted) throw mediaError('You can only delete photos you added.', 403);
  await auditMedia(ctx, 'deleted', `${deleted} photos: ${ids.slice(0, 60).join(', ')}`);
  return { deleted, skipped: ids.length - deleted };
}

export async function restoreMedia(ctx: MediaContext, body: any) {
  const ids = idList(body?.ids);
  const scope: any = { id: { $in: ids }, company_id: ctx.companyId, status: 'deleted' };
  if (!ctx.can.delete_any) scope.uploaded_by_email = String(ctx.user.email).toLowerCase();
  const result = await ctx.db.MediaAsset.updateMany(scope, { $set: { status: 'ready' }, $unset: { deleted_at: '', deleted_by: '' } });
  const restored = Number(result?.updated) || 0;
  if (!restored) throw mediaError('Those photos could not be restored.', 403);
  await auditMedia(ctx, 'restored', `${restored} photos: ${ids.slice(0, 60).join(', ')}`);
  return { restored };
}

export const canChange = (ctx: MediaContext, asset: any) => ctx.can.delete_any || isOwnUpload(ctx, asset);