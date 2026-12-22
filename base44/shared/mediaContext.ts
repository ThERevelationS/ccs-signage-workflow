// Request context for every media action: who is asking, which company they
// belong to, and the job lookups that enforce the company boundary.
import { defaultCompany, listCompanies } from './companyScope.ts';
import { describeJob, mediaError, mediaPermissions } from './mediaModel.ts';

export type MediaContext = {
  base44: any;
  db: any;
  user: any;
  companyId: string;
  companyName: string;
  defaultCompanyId: string;
  sessionToken: string;
  browserOrigin: string;
  appUrl: string;
  can: ReturnType<typeof mediaPermissions>;
  defer: (work: Promise<unknown>) => void;
};

export async function createMediaContext(base44: any, user: any, request: {
  sessionToken?: string; browserOrigin?: string; appUrl?: string; defer?: (work: Promise<unknown>) => void;
} = {}): Promise<MediaContext> {
  const companyId = String(user?.company_id || '');
  if (!companyId) throw mediaError('Your account is not assigned to a company yet.', 403);
  const companies = await listCompanies(base44);
  return {
    base44,
    db: base44.asServiceRole.entities,
    user,
    companyId,
    companyName: String(user?.company_name || 'Company'),
    defaultCompanyId: String(defaultCompany(companies)?.id || ''),
    sessionToken: String(request.sessionToken || ''),
    browserOrigin: String(request.browserOrigin || ''),
    appUrl: String(request.appUrl || '').replace(/\/$/, ''),
    can: mediaPermissions(user),
    defer: request.defer || ((work) => { work.catch(() => {}); }),
  };
}

const JOB_FIELDS = [
  'id', 'title', 'client_name', 'customer_id', 'est_inv_at', 'corbridge_invoice_number', 'install_location',
  'current_stage', 'deleted', 'company_id',
];
const jobCache = new Map<string, { job: any; at: number }>();

// Jobs created before companies existed carry no company, so they belong to the
// install's original company. Anyone else asking for one gets "not found".
export async function loadJobs(ctx: MediaContext, ids: string[]): Promise<Map<string, any>> {
  const wanted = [...new Set(ids.map((id) => String(id || '')).filter((id) => /^[\w-]{6,64}$/.test(id)))];
  const found = new Map<string, any>();
  const missing: string[] = [];
  for (const id of wanted) {
    const hit = jobCache.get(id);
    if (hit && Date.now() - hit.at < 60_000) found.set(id, hit.job);
    else missing.push(id);
  }
  if (missing.length) {
    const page = await ctx.db.WorkOrder.filter({ id: { $in: missing } }, { limit: missing.length, fields: JOB_FIELDS });
    if (jobCache.size > 1000) jobCache.clear();
    for (const job of page.items || []) {
      jobCache.set(job.id, { job, at: Date.now() });
      found.set(job.id, job);
    }
  }
  for (const [id, job] of found) {
    if (String(job.company_id || ctx.defaultCompanyId) !== ctx.companyId) found.delete(id);
  }
  return found;
}

export async function requireJob(ctx: MediaContext, id: unknown) {
  const job = (await loadJobs(ctx, [String(id || '')])).get(String(id || ''));
  if (!job) throw mediaError('That job could not be found.', 404);
  return job;
}

// The job facts copied onto each photo so galleries can search and caption
// without reading the job again.
export function jobStamp(job: any) {
  const { client_name, job_title, job_ref, stage } = describeJob(job);
  return { work_order_id: job.id, customer_id: String(job.customer_id || ''), client_name, job_title, job_ref, stage };
}

export async function requireAsset(ctx: MediaContext, id: unknown) {
  const mediaId = String(id || '');
  if (!/^[\w-]{6,64}$/.test(mediaId)) throw mediaError('That photo could not be found.', 404);
  const asset = await ctx.db.MediaAsset.get(mediaId).catch((error: any) => {
    if (error?.status === 404) return null;
    throw error;
  });
  if (!asset || asset.company_id !== ctx.companyId) throw mediaError('That photo could not be found.', 404);
  return asset;
}

export const isOwnUpload = (ctx: MediaContext, asset: any) =>
  String(asset?.uploaded_by_email || '').toLowerCase() === String(ctx.user.email || '').toLowerCase();

export async function auditMedia(ctx: MediaContext, action: string, detail: string) {
  await ctx.db.AdminAuditLog.create({
    actor_email: String(ctx.user.email || '').toLowerCase(),
    action: `media.${action}`,
    detail: String(detail).slice(0, 2000),
    company_id: ctx.companyId,
    company_name: ctx.companyName,
    at: new Date().toISOString(),
  }).catch((error: any) => console.warn('media audit write failed:', error?.message));
}