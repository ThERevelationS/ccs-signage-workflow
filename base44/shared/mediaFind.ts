// Finding things: photos by what they prove, jobs near a spot, and the filters
// a person saved to use again.
import { idsOf, me, readJobs } from './jobTasks.ts';
import type { MediaContext } from './mediaContext.ts';
import { buildMediaQuery, describeJob, mediaError } from './mediaModel.ts';
import { list, readAll, unique } from './readAll.ts';

const ROLES = ['before', 'done', 'reference'];
export const EVIDENCE = [...ROLES, 'checklist', 'none'];

// The gallery filters, plus `evidence`: how a photo is used on tasks and
// checklists. 'none' means it isn't used anywhere yet.
export async function mediaQuery(ctx: MediaContext, filters: any = {}) {
  const query = buildMediaQuery(ctx.companyId, filters);
  const asked = list(filters?.evidence).filter((kind) => EVIDENCE.includes(kind));
  if (!asked.length) return query;
  const job = query.work_order_id ? { work_order_id: query.work_order_id } : {};
  const scope = { company_id: ctx.companyId, ...job };
  const roles = asked.filter((kind) => ROLES.includes(kind));
  const none = asked.includes('none');
  const [tasks, answers] = await Promise.all([
    roles.length || none ? readAll(ctx.db.MediaTaskLink, { ...scope, ...(none ? {} : { role: { $in: roles } }) }, ['media_id', 'role']) : [],
    asked.includes('checklist') || none ? readAll(ctx.db.MediaChecklistLink, scope, ['media_id']) : [],
  ]);
  const used = unique([...tasks.filter((link) => roles.includes(link.role)), ...(asked.includes('checklist') ? answers : [])].map((link) => link.media_id));
  const either: any[] = [{ id: { $in: used } }];
  if (none) either.push({ id: { $nin: unique([...tasks, ...answers].map((link) => link.media_id)) } });
  return { ...query, $and: [...(query.$and || []), { $or: either }] };
}

// ---------- jobs near a spot ----------

const REACH_M = 300;
const radians = (degrees: number) => (degrees * Math.PI) / 180;
function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const x = Math.sin(radians(b.lat - a.lat) / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lng - a.lng) / 2) ** 2;
  return 12_742_000 * Math.asin(Math.sqrt(x));
}

// Goes by where earlier photos of each job were taken, so it knows a site from
// its second visit on. The spot itself is only used for this and never kept.
export async function nearbyJobs(ctx: MediaContext, body: any) {
  const spot = { lat: Number(body?.lat), lng: Number(body?.lng) };
  if (!(Math.abs(spot.lat) <= 90 && Math.abs(spot.lng) <= 180) || body?.lat === null || body?.lng === null) throw mediaError('Your location could not be read.');
  const up = REACH_M / 111_000;
  const across = up / Math.max(0.1, Math.cos(radians(spot.lat)));
  const page = await ctx.db.MediaAsset.filter({
    company_id: ctx.companyId, status: 'ready', gps_lat: { $gte: spot.lat - up, $lte: spot.lat + up }, gps_lng: { $gte: spot.lng - across, $lte: spot.lng + across },
  }, { sort: '-captured_at', limit: 500, fields: ['id', 'work_order_id', 'gps_lat', 'gps_lng'] });
  const nearest = new Map<string, number>();
  for (const photo of page.items) {
    const away = metersBetween(spot, { lat: photo.gps_lat, lng: photo.gps_lng });
    if (away <= REACH_M) nearest.set(photo.work_order_id, Math.min(away, nearest.get(photo.work_order_id) ?? Infinity));
  }
  const jobs = await readJobs(ctx, [...nearest.keys()]);
  return {
    jobs: [...jobs.values()].map((job) => ({ id: job.id, customer_id: String(job.customer_id || ''), ...describeJob(job), away_m: Math.round(nearest.get(job.id)!) }))
      .sort((a, b) => a.away_m - b.away_m).slice(0, 6),
  };
}

// ---------- saved filters ----------

const KEYS = ['q', 'from', 'to', 'range', 'kind', 'people', 'stages', 'tags', 'evidence', 'annotated', 'view', 'show'];
const mine = (ctx: MediaContext) => ({ company_id: ctx.companyId, owner_email: me(ctx).email });

export async function listViews(ctx: MediaContext) {
  const rows = await readAll(ctx.db.MediaSavedView, mine(ctx), ['id', 'name', 'address']);
  return { views: rows.map(({ id, name, address }) => ({ id, name, address })).sort((a, b) => a.name.localeCompare(b.name)) };
}

// Saving under a name that is already there replaces it.
export async function saveView(ctx: MediaContext, body: any) {
  const name = String(body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!name) throw mediaError('Give this filter a name.');
  const given = new URLSearchParams(String(body?.address || '').slice(0, 2000));
  const kept = new URLSearchParams([...given].filter(([key]) => KEYS.includes(key)));
  if (![...kept.keys()].some((key) => key !== 'view')) throw mediaError('Choose at least one filter first.');
  const known = await readAll(ctx.db.MediaSavedView, mine(ctx), ['id', 'name']);
  const same = known.find((row) => row.name.toLowerCase() === name.toLowerCase());
  if (same) await ctx.db.MediaSavedView.update(same.id, { name, address: kept.toString() });
  else if (known.length >= 50) throw mediaError('You have 50 saved filters. Delete one first.');
  else await ctx.db.MediaSavedView.create({ ...mine(ctx), name, address: kept.toString() });
  return listViews(ctx);
}

export async function deleteView(ctx: MediaContext, body: any) {
  const [id] = idsOf([body?.view_id]);
  if (!id) throw mediaError('That saved filter no longer exists.', 404);
  await ctx.db.MediaSavedView.deleteMany({ id, ...mine(ctx) });
  return listViews(ctx);
}