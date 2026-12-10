// Shared kiosk authorization.
//
// A kiosk device is a shared shop-floor computer with NO personal identity. It
// carries one revocable access key; the server resolves that key to a device +
// policy and answers with the exact pages and operations it may use. Every
// gateway consults this module, so "hidden in the menu" is never the boundary —
// the request itself is refused.

export const KIOSK_PAGES = [
  'TimeClock', 'MyWorkflow', 'MainWorkflow', 'SalesPipeline', 'Opportunities',
  'Estimating', 'Permitting', 'Design', 'Production', 'Fabrication',
  'InstallationDeliver', 'OrderForm', 'Inventory',
] as const;

export const KIOSK_OPERATIONS = ['timeclock.use', 'task.create', 'task.edit', 'task.complete'] as const;

export const DEFAULT_KIOSK_PAGES = ['TimeClock', 'MyWorkflow'];
export const DEFAULT_KIOSK_OPERATIONS = ['timeclock.use', 'task.create', 'task.edit', 'task.complete'];

// Entities a kiosk may read, per allowed page. Only operational records — no
// credentials, sessions, payroll aggregates, settings or admin data, and never
// an owner-scoped row set the kiosk has no identity for.
export const KIOSK_PAGE_READS: Record<string, string[]> = {
  TimeClock: [],
  MyWorkflow: ['WorkOrder', 'GeneralTask', 'Announcement', 'Customer', 'ProductActivity'],
  MainWorkflow: ['WorkOrder', 'GeneralTask', 'Announcement', 'Customer', 'ProductActivity'],
  SalesPipeline: ['WorkOrder', 'Customer', 'OpportunityActivity', 'SalesFilter'],
  Opportunities: ['WorkOrder', 'Customer', 'OpportunityActivity'],
  Estimating: ['WorkOrder', 'AllInOneEstimate', 'Customer', 'GeneralTask'],
  Permitting: ['WorkOrder', 'PermitLineItem', 'PermitLocality', 'JurisdictionProfile', 'GeneralTask'],
  Design: ['WorkOrder', 'GeneralTask', 'Customer', 'Announcement'],
  Production: ['WorkOrder', 'GeneralTask'],
  Fabrication: ['WorkOrder', 'GeneralTask'],
  InstallationDeliver: ['WorkOrder', 'GeneralTask'],
  OrderForm: ['Order', 'Customer', 'WorkOrder'],
  Inventory: ['Inventory'],
};

// Operation → the entity/operation pairs it grants. A kiosk can never write
// anything that is not reachable from one of its enabled operations.
export const KIOSK_WRITE_GRANTS: Record<string, Record<string, string[]>> = {
  'task.create': { GeneralTask: ['create'] },
  'task.edit': { GeneralTask: ['update', 'updateMany'] },
  'task.complete': { GeneralTask: ['update', 'updateMany'] },
};

export function normalizePages(values: unknown): string[] {
  const allowed = new Set<string>(KIOSK_PAGES as readonly string[]);
  const list = Array.isArray(values) ? values : [];
  return [...new Set(list.map((v) => String(v || '').trim()).filter((v) => allowed.has(v)))];
}

export function normalizeOperations(values: unknown): string[] {
  const allowed = new Set<string>(KIOSK_OPERATIONS as readonly string[]);
  const list = Array.isArray(values) ? values : [];
  return [...new Set(list.map((v) => String(v || '').trim()).filter((v) => allowed.has(v)))];
}

export function kioskReadEntities(pages: string[]): string[] {
  const out = new Set<string>();
  for (const page of pages) {
    for (const entity of KIOSK_PAGE_READS[page] || []) out.add(entity);
  }
  return [...out];
}

export function kioskWriteAllowed(operations: string[], entity: string, op: string): boolean {
  for (const operation of operations) {
    const grants = KIOSK_WRITE_GRANTS[operation];
    if (grants && grants[entity] && grants[entity].includes(op)) return true;
  }
  return false;
}

function b64url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashKioskKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(key)));
  return b64url(digest);
}

export function generateKioskKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `kk_${b64url(bytes.buffer)}`;
}

export function kioskKeyPreview(key: string): string {
  return String(key || '').slice(0, 11);
}

export type KioskPrincipal = {
  device: any;
  policy: any;
  pages: string[];
  operations: string[];
  readEntities: string[];
};

const principalCache = new Map<string, { value: KioskPrincipal | { reason: string; device?: any }; expires: number }>();
const PRINCIPAL_TTL_MS = 10_000;

// Resolve an access key to its device and policy. Returns { reason } instead of
// throwing so callers can distinguish "never existed" from "revoked".
export async function resolveKioskPrincipal(base44: any, key: unknown): Promise<any> {
  const raw = String(key || '').trim();
  if (!/^kk_[A-Za-z0-9_-]{20,120}$/.test(raw)) return { reason: 'invalid' };

  const tokenHash = await hashKioskKey(raw);
  const hit = principalCache.get(tokenHash);
  if (hit && hit.expires > Date.now()) return hit.value;

  const store = (value: any) => {
    if (principalCache.size > 200) principalCache.clear();
    principalCache.set(tokenHash, { value, expires: Date.now() + PRINCIPAL_TTL_MS });
    return value;
  };

  const rows = await base44.asServiceRole.entities.KioskDevice.filter({ token_hash: tokenHash });
  if (!Array.isArray(rows) || rows.length !== 1) return store({ reason: 'invalid' });
  const device = rows[0];
  if (device?.device_status !== 'active') return store({ reason: 'revoked', device });
  // A device with no policy has no allowlist — fail closed rather than guess.
  if (!String(device?.policy_id || '').trim()) return store({ reason: 'revoked', device });

  const policy = await base44.asServiceRole.entities.KioskPolicy
    .get(device.policy_id)
    .catch((error: any) => (Number(error?.status) === 404 ? null : Promise.reject(error)));
  if (!policy || policy.status !== 'active') return store({ reason: 'revoked', device });

  const pages = normalizePages(policy.allowed_pages);
  const operations = normalizeOperations(policy.allowed_operations);
  return store({
    device,
    policy,
    pages,
    operations,
    readEntities: kioskReadEntities(pages),
  });
}

// Strip anything a browser should never see from a device row.
export function publicKioskDevice(device: any) {
  if (!device) return null;
  return {
    id: device.id,
    label: device.label || '',
    device_status: device.device_status || 'active',
    key_preview: device.key_preview || '',
    last_seen_at: device.last_seen_at || '',
    revoked_at: device.revoked_at || '',
    created_date: device.created_date || '',
  };
}