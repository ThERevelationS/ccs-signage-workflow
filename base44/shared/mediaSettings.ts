// Company photo settings: destinations, folder naming, the tag library, and the
// admin tools that check and preview them.
import { auditMedia, MediaContext, requireJob } from './mediaContext.ts';
import {
  categoryOf, cleanStorageRules, FILE_TOKENS, FOLDER_TOKENS, MEDIA_LIMITS, mediaError, namingValues, normalizeMediaSettings,
  renderFileName, renderFolder, resolveStorageRoute, STORAGE_CATEGORIES, STORAGE_PROVIDERS, templateProblem,
} from './mediaModel.ts';
import { ensureDriveRoot, testDrive } from './mediaStorageDrive.ts';
import { linkedCustomerFolder, serverStatus } from './mediaStorageServer.ts';

const cache = new Map<string, { settings: any; at: number }>();

export async function loadMediaSettings(ctx: MediaContext, fresh = false) {
  const hit = cache.get(ctx.companyId);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.settings;
  const rows = await ctx.db.MediaSettings.filter({ company_id: ctx.companyId }, 'created_date', 1);
  const settings = normalizeMediaSettings(rows?.[0]);
  cache.set(ctx.companyId, { settings, at: Date.now() });
  return settings;
}

async function writeMediaSettings(ctx: MediaContext, current: any, patch: any) {
  const values = { ...patch, revision: current.revision + 1, updated_by_email: ctx.user.email };
  cache.delete(ctx.companyId);
  if (!current.id) {
    await ctx.db.MediaSettings.create({ company_id: ctx.companyId, ...values });
  } else {
    const result = await ctx.db.MediaSettings.updateMany({ id: current.id, revision: current.revision }, { $set: values });
    if (result?.updated !== 1) throw mediaError('Someone else just changed these settings. Reload and try again.', 409);
  }
  return loadMediaSettings(ctx, true);
}

// The Drive and shop-server connections were set up for the original company,
// so no other company may read or write through them.
export const providerAllowed = (ctx: MediaContext, provider: string) =>
  provider === 'app' || (Boolean(STORAGE_PROVIDERS[provider]) && ctx.companyId === ctx.defaultCompanyId);

function requireStorageAdmin(ctx: MediaContext) {
  if (!ctx.can.manage_storage) throw mediaError('Only company administrators can manage photo storage.', 403);
}

export function routeFor(ctx: MediaContext, settings: any, job: any, category: string) {
  const route = resolveStorageRoute(settings.storage.rules, { work_order_id: job.id, customer_id: job.customer_id, category });
  return {
    provider: providerAllowed(ctx, route.provider) ? route.provider : 'app',
    copy_to: route.copy_to && providerAllowed(ctx, route.copy_to) ? route.copy_to : '',
    policy: route.policy,
  };
}

// Where one file goes and what it is called. A customer folder that already
// exists on the shop server is reused in place of the customer part of the path.
export async function placeFile(ctx: MediaContext, settings: any, input: { job: any; asset: any; provider: string; part?: string }) {
  const derived = input.part && input.part !== 'original' ? input.part.replace('_', ' ') : '';
  const category = derived ? 'preview' : categoryOf(input.asset.kind);
  const values = namingValues({ company: ctx.companyName, job: input.job, asset: input.asset, category });
  let folder = renderFolder(settings.storage.folder_template, values);
  if (input.provider === 'shop_server') {
    const linked = await linkedCustomerFolder(ctx.db, input.job.customer_id, settings.storage.server_root_key);
    if (linked) folder = `${linked}/${values.JobNumber ? renderFolder('{JobNumber}/{MediaCategory}', values) : values.MediaCategory}`;
  }
  const uniqueId = String(input.asset.id || 'xxxxxxxx').slice(-8);
  const name = renderFileName(settings.storage.file_template, values, derived ? `${uniqueId} ${derived}` : uniqueId, derived ? 'jpg' : input.asset.file_ext || 'jpg');
  return { folder, name };
}

export async function driveRootId(ctx: MediaContext, settings: any) {
  const saved = { id: settings.storage.drive_root_id, name: settings.storage.drive_root_name };
  if (saved.id) return saved.id;
  const root = await ensureDriveRoot(ctx.base44, saved, ctx.companyName);
  const current = await loadMediaSettings(ctx, true);
  await writeMediaSettings(ctx, current, { storage: { ...current.storage, drive_root_id: root.id, drive_root_name: root.name } });
  return root.id;
}

export async function getSettings(ctx: MediaContext) {
  requireStorageAdmin(ctx);
  const [settings, server] = await Promise.all([
    loadMediaSettings(ctx, true),
    providerAllowed(ctx, 'shop_server') ? serverStatus(ctx.db) : null,
  ]);
  const drive = providerAllowed(ctx, 'google_drive')
    ? await ctx.base44.asServiceRole.connectors.getConnection('googledrive').then((c: any) => Boolean(c?.accessToken)).catch(() => false)
    : false;
  return {
    settings,
    categories: STORAGE_CATEGORIES,
    folder_tokens: FOLDER_TOKENS,
    file_tokens: FILE_TOKENS,
    limits: { photo_bytes: MEDIA_LIMITS.photo_bytes, video_bytes: MEDIA_LIMITS.video_bytes },
    providers: Object.entries(STORAGE_PROVIDERS).map(([key, provider]) => ({
      key,
      ...provider,
      available: providerAllowed(ctx, key),
      connected: key === 'app' || (key === 'google_drive' ? drive : Boolean(server?.online && server.roots.length)),
      ...(key === 'shop_server' && server ? { online: server.online, last_seen_ms: server.last_seen_ms, roots: server.roots } : {}),
    })),
  };
}

export async function saveSettings(ctx: MediaContext, body: any) {
  requireStorageAdmin(ctx);
  const current = await loadMediaSettings(ctx, true);
  if (Number(body?.revision) !== current.revision) throw mediaError('Someone else just changed these settings. Reload and try again.', 409);
  const storage = body?.storage || {};
  const folderProblem = templateProblem(storage.folder_template, FOLDER_TOKENS);
  if (folderProblem) throw mediaError(`Folders: ${folderProblem}`);
  const fileProblem = templateProblem(storage.file_template, FILE_TOKENS, true);
  if (fileProblem) throw mediaError(`File names: ${fileProblem}`);
  const rules = cleanStorageRules(storage.rules);
  for (const rule of rules) {
    if (!providerAllowed(ctx, rule.provider) || (rule.copy_to && !providerAllowed(ctx, rule.copy_to))) {
      throw mediaError('That storage connection belongs to another company.', 403);
    }
  }
  const server_root_key = String(storage.server_root_key || '').slice(0, 60);
  if (rules.some((rule) => rule.copy_to === 'shop_server') && !server_root_key) {
    throw mediaError('Choose which shop server folder the copies should go into.');
  }
  const settings = await writeMediaSettings(ctx, current, {
    storage: { ...current.storage, rules, server_root_key, folder_template: storage.folder_template.trim(), file_template: storage.file_template.trim() },
    capture: { location: body?.capture?.location !== false },
  });
  await auditMedia(ctx, 'storage_settings_saved', JSON.stringify({ before: current.storage.rules, after: settings.storage.rules }));
  return { settings };
}

export async function testProvider(ctx: MediaContext, provider: string) {
  requireStorageAdmin(ctx);
  if (!providerAllowed(ctx, provider)) throw mediaError('That storage connection is not available to this company.', 403);
  if (provider === 'google_drive') {
    const settings = await loadMediaSettings(ctx, true);
    const saved = { id: settings.storage.drive_root_id, name: settings.storage.drive_root_name };
    const { root, ...result } = await testDrive(ctx.base44, saved, ctx.companyName);
    if (root.id !== saved.id) {
      await writeMediaSettings(ctx, settings, { storage: { ...settings.storage, drive_root_id: root.id, drive_root_name: root.name } });
    }
    return { ok: true, provider, folder: root.name, ...result };
  }
  if (provider === 'shop_server') {
    const status = await serverStatus(ctx.db);
    if (!status.online) throw mediaError('The shop server agent is not connected, so nothing can be saved there yet.', 503);
    if (!status.roots.length) throw mediaError('The shop server is online, but no shared folders are set up yet.', 409);
    return { ok: true, provider, folder: status.roots.map((root: any) => root.name).join(', ') };
  }
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'storage-test.jpg', { type: 'image/jpeg' });
  const stored = await ctx.base44.asServiceRole.integrations.Core.UploadPrivateFile({ file });
  if (!stored?.file_uri) throw mediaError('App storage did not keep the test file.', 502);
  return { ok: true, provider };
}

export async function previewRoute(ctx: MediaContext, body: any) {
  requireStorageAdmin(ctx);
  const [settings, job] = await Promise.all([loadMediaSettings(ctx, true), requireJob(ctx, body?.work_order_id)]);
  const draft = body?.storage ? normalizeMediaSettings({ storage: { ...settings.storage, ...body.storage } }) : settings;
  const category = STORAGE_CATEGORIES[body?.category] ? String(body.category) : 'photo_original';
  const kind = category === 'video_original' ? 'video' : 'photo';
  const route = routeFor(ctx, draft, job, category);
  const now = new Date().toISOString();
  const asset = {
    id: 'a1b2c3d4', kind, file_ext: kind === 'video' ? 'mp4' : 'jpg', file_name: kind === 'video' ? 'IMG_2041.MOV' : 'IMG_2041.JPG',
    captured_day: now.slice(0, 10), captured_time: '09:30', uploaded_by_name: ctx.user.full_name || ctx.user.email,
  };
  const describe = async (provider: string) => ({
    provider,
    label: STORAGE_PROVIDERS[provider].label,
    // App storage is addressed by id, so folders only apply to browsable places.
    ...(provider === 'app' ? { folder: '', name: '' } : await placeFile(ctx, draft, { job, asset, provider, part: category === 'preview' ? 'preview' : 'original' })),
  });
  return {
    policy: route.policy,
    primary: await describe(route.provider),
    copy: route.copy_to && category !== 'preview' ? await describe(route.copy_to) : null,
  };
}

export async function saveTagLibrary(ctx: MediaContext, body: any) {
  if (!ctx.can.manage_tags) throw mediaError('Only managers can change the tag list.', 403);
  const current = await loadMediaSettings(ctx, true);
  const { tags } = normalizeMediaSettings({ tags: (Array.isArray(body?.tags) ? body.tags : []).slice(0, 200) });
  const names = tags.map((tag: any) => tag.name.toLowerCase());
  if (new Set(names).size !== names.length) throw mediaError('Two tags have the same name.');
  const settings = await writeMediaSettings(ctx, current, { tags });
  await auditMedia(ctx, 'tag_list_saved', tags.map((tag: any) => (tag.archived ? `${tag.name} (hidden)` : tag.name)).join(', '));
  return { tags: settings.tags };
}