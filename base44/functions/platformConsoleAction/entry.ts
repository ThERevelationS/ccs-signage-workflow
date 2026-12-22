import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { isOwnerRecord } from '../../shared/ownerRole.ts';
import {
  auditCompany,
  clearCompanyCache,
  clearMembershipCache,
  defaultCompany,
  listCompanies,
  loadMembership,
  normalizeCompanyRole,
  publicCompany,
  publicMembership,
  slugifyCompany,
} from '../../shared/companyScope.ts';

// Platform console gateway — the operating surface for the software company
// itself: owner registrations, company onboarding, the data packages a new
// company sends over, the support desk, and time-boxed support access.
//
// Tiers:
//   - Platform owner (the app's owner tier): everything, including approving an
//     onboarding into a real Company and granting support access.
//   - Elevated team member (full admin): the queues and tickets, but opening a
//     company's detail requires a live support grant from a platform owner.
//   - Everyone else: refused.

const cleanEmail = (value: unknown) => String(value || '').trim().toLowerCase();
const cleanText = (value: unknown, max: number) => String(value || '').trim().slice(0, max);
const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

const DEFAULT_PACKAGES = [
  { key: 'parts_inventory', label: 'Parts inventory' },
  { key: 'client_database', label: 'Client database' },
  { key: 'company_reports', label: 'Company reports' },
  { key: 'price_book', label: 'Price book / pricing' },
  { key: 'open_jobs', label: 'Open jobs & work orders' },
  { key: 'staff_list', label: 'Staff list' },
];

const PACKAGE_STATUSES = ['pending', 'requested', 'received', 'imported', 'not_applicable'];
const ONBOARDING_STATUSES = ['requested', 'reviewing', 'approved', 'data_collection', 'importing', 'live', 'declined'];
const TICKET_STATUSES = ['open', 'in_progress', 'waiting_on_customer', 'resolved', 'closed'];
const TICKET_CATEGORIES = ['bug', 'question', 'feature_request', 'data_import', 'billing', 'access'];
const TICKET_SEVERITIES = ['low', 'normal', 'high', 'urgent'];

function defaultPackages() {
  return DEFAULT_PACKAGES.map((item) => ({ ...item, status: 'pending', notes: '' }));
}

function cleanPackages(value: unknown) {
  if (!Array.isArray(value)) return null;
  return value.slice(0, 20).map((item: any) => ({
    key: cleanText(item?.key, 60),
    label: cleanText(item?.label, 120),
    status: PACKAGE_STATUSES.includes(String(item?.status)) ? String(item.status) : 'pending',
    notes: cleanText(item?.notes, 500),
  })).filter((item) => item.key && item.label);
}

function onboardingView(row: any) {
  return {
    id: row?.id,
    company_name: row?.company_name || '',
    owner_full_name: row?.owner_full_name || '',
    owner_email: row?.owner_email || '',
    owner_phone: row?.owner_phone || '',
    website: row?.website || '',
    source: row?.source || 'new_company',
    source_software: row?.source_software || '',
    status: row?.status || 'requested',
    data_packages: Array.isArray(row?.data_packages) ? row.data_packages : [],
    company_id: row?.company_id || '',
    assigned_to_email: row?.assigned_to_email || '',
    notes: row?.notes || '',
    decline_reason: row?.decline_reason || '',
    request_source: row?.request_source || 'self_registration',
    requested_by_email: row?.requested_by_email || '',
    approved_at: row?.approved_at || '',
    created_date: row?.created_date || '',
  };
}

function ticketView(row: any) {
  return {
    id: row?.id,
    company_id: row?.company_id || '',
    company_name: row?.company_name || '',
    subject: row?.subject || '',
    description: row?.description || '',
    category: row?.category || 'question',
    severity: row?.severity || 'normal',
    status: row?.status || 'open',
    reporter_email: row?.reporter_email || '',
    reporter_name: row?.reporter_name || '',
    assigned_to_email: row?.assigned_to_email || '',
    resolution: row?.resolution || '',
    notes: Array.isArray(row?.notes) ? row.notes : [],
    last_activity_at: row?.last_activity_at || row?.updated_date || row?.created_date || '',
    created_date: row?.created_date || '',
  };
}

function grantView(row: any, now: number) {
  const expires = Date.parse(String(row?.expires_at || ''));
  const live = String(row?.status || 'active') === 'active' && Number.isFinite(expires) && expires > now;
  return {
    id: row?.id,
    company_id: row?.company_id || '',
    company_name: row?.company_name || '',
    platform_user_email: row?.platform_user_email || '',
    reason: row?.reason || '',
    ticket_id: row?.ticket_id || '',
    status: live ? 'active' : (String(row?.status) === 'revoked' ? 'revoked' : 'expired'),
    expires_at: row?.expires_at || '',
    granted_by: row?.granted_by || '',
    created_date: row?.created_date || '',
  };
}

async function ensureStaffRow(base44: any, email: string, fullName: string) {
  const AuthorizedEmail = base44.asServiceRole.entities.AuthorizedEmail;
  const rows = await AuthorizedEmail.filter({ email });
  if (!Array.isArray(rows)) throw Object.assign(new Error('Staff records could not be read'), { status: 503 });
  if (rows.length > 1) throw Object.assign(new Error('This email has duplicate staff records. Resolve them first.'), { status: 409 });
  if (rows.length === 1) return rows[0];
  return await AuthorizedEmail.create({ email, full_name: cleanText(fullName, 500), role: 'user' });
}

async function uniqueSlug(base44: any, name: string) {
  const companies = await listCompanies(base44);
  const base = slugifyCompany(name);
  let slug = base;
  let n = 2;
  const taken = new Set(companies.map((c: any) => String(c?.slug || '')));
  while (taken.has(slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 2 });
    const body = await req.json().catch(() => ({}));
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (!actor?.email) return fail('Authentication required', 401);

    const actorEmail = cleanEmail(actor.email);
    const platformOwner = isOwnerRecord(actor);
    const platformTeam = platformOwner || actor?.is_full_admin === true;
    if (!platformTeam) return fail('The platform console is limited to the platform team.', 403);

    const entities = base44.asServiceRole.entities;
    const action = String(body?.action || '').trim();

    // ---- console home ----
    if (action === 'overview') {
      const now = Date.now();
      const [onboarding, tickets, grants, companies] = await Promise.all([
        entities.CompanyOnboarding.list('-created_date', 500).catch(() => []),
        entities.SupportTicket.list('-created_date', 500).catch(() => []),
        entities.SupportAccessGrant.list('-created_date', 200).catch(() => []),
        listCompanies(base44),
      ]);
      const onboardingRows = Array.isArray(onboarding) ? onboarding : [];
      const ticketRows = Array.isArray(tickets) ? tickets : [];
      const grantRows = Array.isArray(grants) ? grants : [];
      return Response.json({
        ok: true,
        is_platform_owner: platformOwner,
        is_platform_team: true,
        companies: companies.map(publicCompany),
        counts: {
          companies: companies.length,
          onboarding_open: onboardingRows.filter((row: any) => !['live', 'declined'].includes(String(row?.status))).length,
          onboarding_live: onboardingRows.filter((row: any) => String(row?.status) === 'live').length,
          tickets_open: ticketRows.filter((row: any) => !['resolved', 'closed'].includes(String(row?.status))).length,
          tickets_urgent: ticketRows.filter((row: any) => String(row?.severity) === 'urgent' && !['resolved', 'closed'].includes(String(row?.status))).length,
        },
        my_grants: grantRows.filter((row: any) => cleanEmail(row?.platform_user_email) === actorEmail).map((row: any) => grantView(row, now)),
      });
    }

    // ---- onboarding pipeline ----
    if (action === 'list_onboarding') {
      const rows = await entities.CompanyOnboarding.list('-created_date', 500);
      return Response.json({ ok: true, onboarding: (Array.isArray(rows) ? rows : []).map(onboardingView) });
    }

    if (action === 'create_onboarding') {
      const companyName = cleanText(body?.company_name, 160);
      const ownerEmail = cleanEmail(body?.owner_email);
      if (!companyName) return fail('A company name is required.');
      if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return fail('A valid owner email is required.');
      const existing = await loadMembership(base44, ownerEmail);
      if (existing) return fail(`${ownerEmail} already belongs to a company. One person can only work for one company.`, 409);
      const created = await entities.CompanyOnboarding.create({
        company_name: companyName,
        owner_email: ownerEmail,
        owner_full_name: cleanText(body?.owner_full_name, 200),
        owner_phone: cleanText(body?.owner_phone, 60),
        website: cleanText(body?.website, 300),
        source: ['new_company', 'corebridge', 'signagent', 'smartsheet', 'cyrious', 'other'].includes(String(body?.source))
          ? String(body.source) : 'new_company',
        source_software: cleanText(body?.source_software, 200),
        status: 'requested',
        data_packages: defaultPackages(),
        assigned_to_email: cleanEmail(body?.assigned_to_email) || actorEmail,
        notes: cleanText(body?.notes, 2000),
        request_source: 'platform',
        requested_by_email: actorEmail,
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'onboarding_create',
        target_email: ownerEmail,
        detail: `Opened onboarding for ${companyName}`,
      });
      return Response.json({ ok: true, onboarding: onboardingView(created) });
    }

    if (action === 'update_onboarding') {
      const id = cleanText(body?.id, 100);
      const row = await entities.CompanyOnboarding.get(id).catch(() => null);
      if (!row) return fail('That onboarding record was not found.', 404);
      const patch: Record<string, unknown> = {};
      if (Object.prototype.hasOwnProperty.call(body, 'status')) {
        const status = String(body?.status || '');
        if (!ONBOARDING_STATUSES.includes(status)) return fail('Choose a valid onboarding status.');
        if (status === 'approved' || status === 'live') {
          return fail('Use Approve to turn an onboarding into a live company.', 400);
        }
        patch.status = status;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'assigned_to_email')) patch.assigned_to_email = cleanEmail(body?.assigned_to_email);
      if (Object.prototype.hasOwnProperty.call(body, 'notes')) patch.notes = cleanText(body?.notes, 4000);
      const packages = cleanPackages(body?.data_packages);
      if (packages) patch.data_packages = packages;
      if (!Object.keys(patch).length) return fail('Nothing to update.');
      const updated = await entities.CompanyOnboarding.update(row.id, patch);
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'onboarding_update',
        target_email: row.owner_email,
        detail: `${row.company_name}: ${Object.keys(patch).join(', ')}`,
      });
      return Response.json({ ok: true, onboarding: onboardingView(updated) });
    }

    if (action === 'approve_onboarding') {
      if (!platformOwner) return fail('Only a platform owner can approve a company onto the platform.', 403);
      const id = cleanText(body?.id, 100);
      const row = await entities.CompanyOnboarding.get(id).catch(() => null);
      if (!row) return fail('That onboarding record was not found.', 404);
      if (row.company_id) return fail('This onboarding already has a company.', 409);

      const ownerEmail = cleanEmail(row.owner_email);
      const existing = await loadMembership(base44, ownerEmail);
      if (existing) return fail(`${ownerEmail} already belongs to another company. Move them first.`, 409);

      const companies = await listCompanies(base44);
      const company = await entities.Company.create({
        name: cleanText(row.company_name, 120) || 'New company',
        slug: await uniqueSlug(base44, row.company_name || 'new-company'),
        status: 'active',
        is_default: companies.length === 0,
        contact_email: ownerEmail,
        owner_email: ownerEmail,
        created_by_email: actorEmail,
        notes: `Onboarded from ${row.source || 'new_company'}`,
      });
      clearCompanyCache();

      const staff = await ensureStaffRow(base44, ownerEmail, row.owner_full_name);
      if (staff?.is_deactivated === true) {
        await entities.AuthorizedEmail.update(staff.id, { is_deactivated: false }).catch(() => {});
      }
      await entities.CompanyMembership.create({
        email: ownerEmail,
        company_id: company.id,
        company_name: company.name || '',
        company_role: 'owner',
        status: 'active',
        assigned_by_email: actorEmail,
        assigned_at: new Date().toISOString(),
        note: 'First owner appointed by onboarding approval',
      });
      clearMembershipCache(ownerEmail);

      const updated = await entities.CompanyOnboarding.update(row.id, {
        status: 'approved',
        company_id: company.id,
        company_name: company.name || row.company_name,
        approved_at: new Date().toISOString(),
      });

      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'onboarding_approve',
        target_email: ownerEmail,
        company,
        detail: `Approved ${company.name} with ${ownerEmail} as owner`,
      });
      return Response.json({ ok: true, onboarding: onboardingView(updated), company: publicCompany(company) });
    }

    if (action === 'decline_onboarding') {
      const id = cleanText(body?.id, 100);
      const row = await entities.CompanyOnboarding.get(id).catch(() => null);
      if (!row) return fail('That onboarding record was not found.', 404);
      const updated = await entities.CompanyOnboarding.update(row.id, {
        status: 'declined',
        decline_reason: cleanText(body?.reason, 1000),
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'onboarding_decline',
        target_email: row.owner_email,
        detail: `${row.company_name}: ${cleanText(body?.reason, 200)}`,
      });
      return Response.json({ ok: true, onboarding: onboardingView(updated) });
    }

    // ---- support desk ----
    if (action === 'list_tickets') {
      const rows = await entities.SupportTicket.list('-created_date', 500);
      return Response.json({ ok: true, tickets: (Array.isArray(rows) ? rows : []).map(ticketView) });
    }

    if (action === 'create_ticket') {
      const companyId = cleanText(body?.company_id, 100);
      const companies = await listCompanies(base44);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('Choose a company for this ticket.', 400);
      const subject = cleanText(body?.subject, 300);
      if (!subject) return fail('A subject is required.');
      const created = await entities.SupportTicket.create({
        company_id: company.id,
        company_name: company.name || '',
        subject,
        description: cleanText(body?.description, 8000),
        category: TICKET_CATEGORIES.includes(String(body?.category)) ? String(body.category) : 'question',
        severity: TICKET_SEVERITIES.includes(String(body?.severity)) ? String(body.severity) : 'normal',
        status: 'open',
        reporter_email: actorEmail,
        reporter_name: cleanText(actor?.full_name, 200),
        assigned_to_email: cleanEmail(body?.assigned_to_email),
        notes: [],
        last_activity_at: new Date().toISOString(),
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'ticket_create',
        company,
        detail: subject,
      });
      return Response.json({ ok: true, ticket: ticketView(created) });
    }

    if (action === 'update_ticket') {
      const id = cleanText(body?.id, 100);
      const row = await entities.SupportTicket.get(id).catch(() => null);
      if (!row) return fail('That ticket was not found.', 404);
      const patch: Record<string, unknown> = {};
      if (Object.prototype.hasOwnProperty.call(body, 'status')) {
        const status = String(body?.status || '');
        if (!TICKET_STATUSES.includes(status)) return fail('Choose a valid ticket status.');
        patch.status = status;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'severity')) {
        const severity = String(body?.severity || '');
        if (!TICKET_SEVERITIES.includes(severity)) return fail('Choose a valid severity.');
        patch.severity = severity;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'category')) {
        const category = String(body?.category || '');
        if (!TICKET_CATEGORIES.includes(category)) return fail('Choose a valid category.');
        patch.category = category;
      }
      if (Object.prototype.hasOwnProperty.call(body, 'assigned_to_email')) patch.assigned_to_email = cleanEmail(body?.assigned_to_email);
      if (Object.prototype.hasOwnProperty.call(body, 'resolution')) patch.resolution = cleanText(body?.resolution, 4000);
      if (!Object.keys(patch).length) return fail('Nothing to update.');
      patch.last_activity_at = new Date().toISOString();
      const updated = await entities.SupportTicket.update(row.id, patch);
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'ticket_update',
        company: { id: row.company_id, name: row.company_name },
        detail: `${row.subject}: ${Object.keys(patch).filter((key) => key !== 'last_activity_at').join(', ')}`,
      });
      return Response.json({ ok: true, ticket: ticketView(updated) });
    }

    if (action === 'add_ticket_note') {
      const id = cleanText(body?.id, 100);
      const text = cleanText(body?.text, 4000);
      if (!text) return fail('A note is required.');
      const row = await entities.SupportTicket.get(id).catch(() => null);
      if (!row) return fail('That ticket was not found.', 404);
      const notes = Array.isArray(row.notes) ? row.notes.slice(-199) : [];
      notes.push({ at: new Date().toISOString(), author_email: actorEmail, text });
      const updated = await entities.SupportTicket.update(row.id, {
        notes,
        last_activity_at: new Date().toISOString(),
      });
      return Response.json({ ok: true, ticket: ticketView(updated) });
    }

    // ---- support access grants ----
    if (action === 'list_grants') {
      const now = Date.now();
      const rows = await entities.SupportAccessGrant.list('-created_date', 200);
      return Response.json({
        ok: true,
        grants: (Array.isArray(rows) ? rows : []).map((row: any) => grantView(row, now)),
        can_grant: platformOwner,
      });
    }

    if (action === 'create_grant') {
      if (!platformOwner) return fail('Only a platform owner can grant support access.', 403);
      const companyId = cleanText(body?.company_id, 100);
      const companies = await listCompanies(base44);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('Choose a company.', 400);
      const reason = cleanText(body?.reason, 500);
      if (!reason) return fail('A reason is required for support access.');
      const hours = Math.min(Math.max(Number(body?.hours) || 4, 1), 24);
      const created = await entities.SupportAccessGrant.create({
        company_id: company.id,
        company_name: company.name || '',
        platform_user_email: cleanEmail(body?.platform_user_email) || actorEmail,
        reason,
        ticket_id: cleanText(body?.ticket_id, 100),
        status: 'active',
        expires_at: new Date(Date.now() + hours * 60 * 60 * 1000).toISOString(),
        granted_by: actorEmail,
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'support_grant',
        target_email: cleanEmail(body?.platform_user_email) || actorEmail,
        company,
        detail: `${hours}h support access: ${reason}`,
      });
      return Response.json({ ok: true, grant: grantView(created, Date.now()) });
    }

    if (action === 'revoke_grant') {
      if (!platformOwner) return fail('Only a platform owner can revoke support access.', 403);
      const id = cleanText(body?.id, 100);
      const row = await entities.SupportAccessGrant.get(id).catch(() => null);
      if (!row) return fail('That support grant was not found.', 404);
      const updated = await entities.SupportAccessGrant.update(row.id, {
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revoked_by: actorEmail,
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'support_revoke',
        target_email: row.platform_user_email,
        company: { id: row.company_id, name: row.company_name },
        detail: 'Support access revoked',
      });
      return Response.json({ ok: true, grant: grantView(updated, Date.now()) });
    }

    // ---- one company, opened for support ----
    if (action === 'company_detail') {
      const companyId = cleanText(body?.company_id, 100);
      const companies = await listCompanies(base44);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('That company was not found.', 404);

      const now = Date.now();
      // A platform owner always has access; an elevated team member needs a
      // live, owner-granted support grant for this exact company.
      let grant: any = null;
      if (!platformOwner) {
        const grants = await entities.SupportAccessGrant.filter({ company_id: company.id, platform_user_email: actorEmail });
        grant = (Array.isArray(grants) ? grants : [])
          .map((row: any) => grantView(row, now))
          .find((row: any) => row.status === 'active') || null;
        if (!grant) {
          return fail('Support access for this company is not granted. Ask a platform owner to open a support window first.', 403);
        }
      }

      const [memberships, tickets, onboarding] = await Promise.all([
        entities.CompanyMembership.filter({ company_id: company.id }).catch(() => []),
        entities.SupportTicket.filter({ company_id: company.id }, '-created_date', 100).catch(() => []),
        entities.CompanyOnboarding.filter({ company_id: company.id }).catch(() => []),
      ]);
      const emails = (Array.isArray(memberships) ? memberships : []).map((row: any) => cleanEmail(row.email));
      const staff = emails.length
        ? await entities.AuthorizedEmail.filter({ email: { $in: emails } }).catch(() => [])
        : [];
      const staffByEmail = new Map((Array.isArray(staff) ? staff : []).map((row: any) => [cleanEmail(row.email), row]));

      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'support_view',
        company,
        detail: grant ? `Opened company detail under support grant ${grant.id}` : 'Platform owner opened company detail',
      });

      return Response.json({
        ok: true,
        company: publicCompany(company),
        grant,
        staff: (Array.isArray(memberships) ? memberships : []).map((membership: any) => ({
          ...publicMembership(membership),
          full_name: staffByEmail.get(cleanEmail(membership.email))?.full_name || '',
          is_deactivated: staffByEmail.get(cleanEmail(membership.email))?.is_deactivated === true,
          last_login_at: staffByEmail.get(cleanEmail(membership.email))?.last_login_at || '',
          app_role: staffByEmail.get(cleanEmail(membership.email))?.role || 'user',
        })),
        tickets: (Array.isArray(tickets) ? tickets : []).map(ticketView),
        onboarding: (Array.isArray(onboarding) ? onboarding : []).map(onboardingView),
        can_manage_company: platformOwner,
        is_platform_owner: platformOwner,
        default_company_id: defaultCompany(companies)?.id || '',
      });
    }

    return fail('Unsupported console action.', 400);
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    if (status === 401) return fail('Authentication required', 401);
    if ([400, 403, 404, 409].includes(status)) return fail(String(error?.message || 'Request refused.'), status);
    console.error('platformConsoleAction error:', error);
    return fail('The console request could not be completed safely.', status === 503 ? 503 : 500);
  }
});