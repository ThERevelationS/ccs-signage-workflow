// Company tenancy — one company per person, enforced server-side.
//
// A staff member belongs to exactly one company through a single
// CompanyMembership row keyed by email. The membership is never editable by
// the person themselves and never editable by their company admin across
// companies: only a platform owner can create a company, appoint its first
// owner, or move a person to a different company. Company owners and admins
// may manage staff inside their own company only.
//
// Legacy rows (staff created before companies existed) have no membership.
// While the install has a single/default company they are adopted into it in
// memory so nobody is locked out; the platform-owner backfill persists the
// real membership rows.

import { isOwnerRecord } from './ownerRole.ts';

export const COMPANY_ROLES = ['owner', 'admin', 'manager', 'member'] as const;
export type CompanyRole = (typeof COMPANY_ROLES)[number];

const ROLE_RANK: Record<string, number> = { owner: 3, admin: 2, manager: 1, member: 0 };

export function normalizeCompanyRole(value: unknown): string {
  const role = String(value || '').trim().toLowerCase();
  return (COMPANY_ROLES as readonly string[]).includes(role) ? role : '';
}

export function companyRoleRank(role: unknown): number {
  const normalized = normalizeCompanyRole(role);
  return normalized ? ROLE_RANK[normalized] : -1;
}

export function companyRoleLabel(role: unknown): string {
  const normalized = normalizeCompanyRole(role);
  if (normalized === 'owner') return 'Company Owner';
  if (normalized === 'admin') return 'Company Admin';
  if (normalized === 'manager') return 'Manager';
  if (normalized === 'member') return 'Staff';
  return 'No company role';
}

export function isPlatformOwner(actor: any): boolean {
  return isOwnerRecord(actor);
}

// Company owners and admins manage their own company's staff. Managers and
// members never do — and a membership in another company grants nothing here.
export function canAdminCompany(actor: any, membership: any): boolean {
  if (isPlatformOwner(actor)) return true;
  if (!membership || String(membership.status || 'active') !== 'active') return false;
  const role = normalizeCompanyRole(membership.company_role);
  return role === 'owner' || role === 'admin';
}

export function slugifyCompany(value: unknown): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'company';
}

export function publicCompany(company: any) {
  if (!company) return null;
  return {
    id: company.id,
    name: company.name || '',
    slug: company.slug || '',
    status: company.status === 'suspended' ? 'suspended' : 'active',
    is_default: company.is_default === true,
    contact_email: company.contact_email || '',
    owner_email: company.owner_email || '',
    notes: company.notes || '',
    created_date: company.created_date || '',
  };
}

export function publicMembership(membership: any) {
  if (!membership) return null;
  return {
    id: membership.id,
    email: membership.email || '',
    company_id: membership.company_id || '',
    company_name: membership.company_name || '',
    company_role: normalizeCompanyRole(membership.company_role) || 'member',
    status: membership.status || 'active',
    assigned_by_email: membership.assigned_by_email || '',
    assigned_at: membership.assigned_at || '',
  };
}

const COMPANIES_TTL_MS = 60_000;
let companiesCache: { rows: any[]; at: number } | null = null;

export function clearCompanyCache() {
  companiesCache = null;
}

export async function listCompanies(base44: any): Promise<any[]> {
  if (companiesCache && Date.now() - companiesCache.at < COMPANIES_TTL_MS) return companiesCache.rows;
  let rows: any[] = [];
  try {
    const loaded = await base44.asServiceRole.entities.Company.list('-created_date', 500);
    if (Array.isArray(loaded)) rows = loaded;
  } catch {
    return companiesCache?.rows || [];
  }
  companiesCache = { rows, at: Date.now() };
  return rows;
}

// The install's original company — the safe default for legacy staff/records.
export function defaultCompany(companies: any[]) {
  const rows = Array.isArray(companies) ? companies : [];
  return rows.find((c: any) => c?.is_default === true) || (rows.length === 1 ? rows[0] : null);
}

const MEMBERSHIP_TTL_MS = 20_000;
const membershipCache = new Map<string, { row: any; at: number }>();

export function clearMembershipCache(email?: string) {
  if (email) membershipCache.delete(String(email || '').trim().toLowerCase());
  else membershipCache.clear();
}

// One row per email. More than one is a data fault: fail closed rather than
// guess which company the person belongs to.
export async function loadMembership(base44: any, email: string): Promise<any> {
  const key = String(email || '').trim().toLowerCase();
  if (!key) return null;
  const cached = membershipCache.get(key);
  if (cached && Date.now() - cached.at < MEMBERSHIP_TTL_MS) return cached.row;
  const rows = await base44.asServiceRole.entities.CompanyMembership.filter({ email: key });
  if (!Array.isArray(rows)) {
    throw Object.assign(new Error('Company membership could not be verified'), { status: 503 });
  }
  const active = rows.filter((row: any) => String(row?.status || 'active') === 'active');
  if (active.length > 1) {
    throw Object.assign(new Error('This person has more than one company membership. A platform owner must resolve it.'), { status: 409 });
  }
  const row = active[0] || null;
  if (membershipCache.size > 2000) membershipCache.clear();
  membershipCache.set(key, { row, at: Date.now() });
  return row;
}

export async function listCompanyMemberships(base44: any, companyId: string): Promise<any[]> {
  const rows = await base44.asServiceRole.entities.CompanyMembership.filter({ company_id: String(companyId || '') });
  if (!Array.isArray(rows)) {
    throw Object.assign(new Error('Company staff could not be read'), { status: 503 });
  }
  return rows.filter((row: any) => String(row?.status || 'active') === 'active');
}

export type CompanyContext = {
  company: any;
  membership: any;
  company_role: string;
  unassigned: boolean;
  is_platform_owner: boolean;
};

// Resolve the single company a staff record belongs to. `snapshot` is the
// shared session snapshot's membership map when the caller already has it.
export async function resolveCompanyContext(base44: any, staffRow: any, snapshot?: any): Promise<CompanyContext> {
  const email = String(staffRow?.email || '').trim().toLowerCase();
  const platformOwner = isOwnerRecord(staffRow);
  let membership: any = snapshot?.membershipByEmail?.get?.(email) || null;
  if (!membership && !snapshot?.membershipByEmail) {
    membership = await loadMembership(base44, email);
  }

  const companies = await listCompanies(base44);
  let company = membership?.company_id
    ? companies.find((c: any) => c?.id === membership.company_id) || null
    : null;

  let unassigned = false;
  let role = normalizeCompanyRole(membership?.company_role);

  if (!company) {
    // Legacy staff (no membership yet, or a membership pointing at a company
    // that no longer exists) are adopted by the install's default company.
    const fallback = defaultCompany(companies);
    if (fallback) {
      company = fallback;
      unassigned = true;
      if (!role) {
        role = platformOwner ? 'owner' : (staffRow?.role === 'admin' ? 'admin' : 'member');
      }
    }
  }

  return {
    company: company || null,
    membership: membership || null,
    company_role: role,
    unassigned,
    is_platform_owner: platformOwner,
  };
}

// A suspended company refuses every one of its staff at the gateway.
export function assertCompanyActive(context: CompanyContext) {
  if (context?.company && String(context.company.status) === 'suspended') {
    throw Object.assign(new Error('This company workspace is suspended.'), { status: 403 });
  }
  return context;
}

export async function auditCompany(base44: any, entry: {
  actor_email?: string;
  action: string;
  target_email?: string;
  detail?: string;
  company?: any;
}) {
  try {
    await base44.asServiceRole.entities.AdminAuditLog.create({
      actor_email: String(entry.actor_email || '').trim().toLowerCase(),
      action: `company.${String(entry.action || 'event')}`,
      target_email: String(entry.target_email || '').trim().toLowerCase(),
      detail: String(entry.detail || '').slice(0, 2000),
      company_id: entry.company?.id || '',
      company_name: entry.company?.name || '',
      at: new Date().toISOString(),
    });
  } catch {
    // Audit is best-effort; it must never undo a completed administrative change.
  }
}

// ---- helpers shared by the company and platform gateways ----

export const cleanEmail = (value: unknown) => String(value || '').trim().toLowerCase();

export const cleanText = (value: unknown, max: number) => String(value || '').trim().slice(0, max);

export function companyFail(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

// A company slug unique across the install.
export async function uniqueCompanySlug(base44: any, name: string, ignoreId = '') {
  const companies = await listCompanies(base44);
  const base = slugifyCompany(name);
  let slug = base;
  let n = 2;
  const taken = new Set(companies.filter((c: any) => c?.id !== ignoreId).map((c: any) => String(c?.slug || '')));
  while (taken.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

// Load (or create) the staff roster record for an email.
export async function ensureStaffRow(base44: any, email: string, fullName: string) {
  const AuthorizedEmail = base44.asServiceRole.entities.AuthorizedEmail;
  const rows = await AuthorizedEmail.filter({ email });
  if (!Array.isArray(rows)) throw Object.assign(new Error('Staff records could not be read'), { status: 503 });
  if (rows.length > 1) {
    throw Object.assign(new Error('This email has duplicate staff records. Resolve them before assigning a company.'), { status: 409 });
  }
  if (rows.length === 1) return { row: rows[0], created: false };
  const created = await AuthorizedEmail.create({
    email,
    full_name: cleanText(fullName, 500),
    role: 'user',
  });
  return { row: created, created: true };
}

// The data packages a new company sends over so the platform team can import
// them: parts inventory, client database, reports, pricing, open jobs, staff.
export const DEFAULT_ONBOARDING_PACKAGES = [
  { key: 'parts_inventory', label: 'Parts inventory' },
  { key: 'client_database', label: 'Client database' },
  { key: 'company_reports', label: 'Company reports' },
  { key: 'price_book', label: 'Price book / pricing' },
  { key: 'open_jobs', label: 'Open jobs & work orders' },
  { key: 'staff_list', label: 'Staff list' },
];

export function defaultOnboardingPackages() {
  return DEFAULT_ONBOARDING_PACKAGES.map((item) => ({ ...item, status: 'pending', notes: '' }));
}