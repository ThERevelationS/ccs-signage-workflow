import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { authenticateSignShopSession } from '../../shared/signShopSession.ts';
import { isOwnerRecord, isOwnerEmail } from '../../shared/ownerRole.ts';
import {
  COMPANY_ROLES,
  auditCompany,
  canAdminCompany,
  clearCompanyCache,
  clearMembershipCache,
  companyRoleRank,
  defaultCompany,
  isPlatformOwner,
  listCompanies,
  listCompanyMemberships,
  loadMembership,
  normalizeCompanyRole,
  publicCompany,
  publicMembership,
  resolveCompanyContext,
  slugifyCompany,
} from '../../shared/companyScope.ts';

// Company administration gateway.
//
// One company per person, no crossing:
//   - Platform owners (the app's owner tier) create companies, appoint each
//     company's first owner, suspend companies, and are the ONLY path that can
//     move a person between companies.
//   - Company owners/admins invite staff and change company roles inside their
//     own company only. Managers and members cannot manage anyone.
//   - A person with a membership in company A can never be given access in
//     company B by anyone but a platform owner, and never holds two at once.

const cleanEmail = (value: unknown) => String(value || '').trim().toLowerCase();
const cleanText = (value: unknown, max: number) => String(value || '').trim().slice(0, max);
const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

async function uniqueSlug(base44: any, name: string, ignoreId = '') {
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
async function ensureStaffRow(base44: any, email: string, fullName: string) {
  const AuthorizedEmail = base44.asServiceRole.entities.AuthorizedEmail;
  const rows = await AuthorizedEmail.filter({ email });
  if (!Array.isArray(rows)) throw Object.assign(new Error('Staff records could not be read'), { status: 503 });
  if (rows.length > 1) throw Object.assign(new Error('This email has duplicate staff records. Resolve them before assigning a company.'), { status: 409 });
  if (rows.length === 1) return { row: rows[0], created: false };
  const created = await AuthorizedEmail.create({
    email,
    full_name: cleanText(fullName, 500),
    role: 'user',
  });
  return { row: created, created: true };
}

// Create or replace a person's single membership. Refuses to create a second
// membership in another company — that is the "no crossing" rule.
async function assignMembership(base44: any, opts: {
  email: string;
  company: any;
  role: string;
  actorEmail: string;
  allowMove?: boolean;
  note?: string;
}) {
  const Membership = base44.asServiceRole.entities.CompanyMembership;
  const email = cleanEmail(opts.email);
  const role = normalizeCompanyRole(opts.role) || 'member';
  const existing = await loadMembership(base44, email);

  if (existing && existing.company_id !== opts.company.id) {
    if (!opts.allowMove) {
      const current = await listCompanies(base44);
      const currentName = current.find((c: any) => c?.id === existing.company_id)?.name || 'another company';
      throw Object.assign(new Error(`This person already belongs to ${currentName}. Only a platform owner can move them between companies.`), { status: 409 });
    }
    // Moving out of a company must not strand it without an owner.
    if (normalizeCompanyRole(existing.company_role) === 'owner') {
      const peers = (await listCompanyMemberships(base44, existing.company_id))
        .filter((row: any) => normalizeCompanyRole(row.company_role) === 'owner' && row.email !== email);
      if (peers.length === 0) {
        throw Object.assign(new Error('That person is the only owner of their current company. Appoint another owner there first.'), { status: 409 });
      }
    }
  }

  const payload = {
    email,
    company_id: opts.company.id,
    company_name: opts.company.name || '',
    company_role: role,
    status: 'active',
    assigned_by_email: opts.actorEmail,
    assigned_at: new Date().toISOString(),
    note: cleanText(opts.note, 500),
  };

  const saved = existing
    ? await Membership.update(existing.id, payload)
    : await Membership.create(payload);

  clearMembershipCache(email);
  clearCompanyCache();

  // Keep the company's owner pointer in step with its owner membership.
  if (role === 'owner') {
    await base44.asServiceRole.entities.Company.update(opts.company.id, { owner_email: email }).catch(() => {});
  }
  return saved;
}

async function companyStaffRows(base44: any, companyId: string) {
  const memberships = await listCompanyMemberships(base44, companyId);
  const emails = memberships.map((m: any) => cleanEmail(m.email)).filter(Boolean);
  const staff = emails.length
    ? await base44.asServiceRole.entities.AuthorizedEmail.filter({ email: { $in: emails } }).catch(() => [])
    : [];
  const byEmail = new Map((Array.isArray(staff) ? staff : []).map((row: any) => [cleanEmail(row.email), row]));
  return memberships.map((membership: any) => {
    const row: any = byEmail.get(cleanEmail(membership.email)) || null;
    return {
      membership_id: membership.id,
      staff_id: row?.id || '',
      email: cleanEmail(membership.email),
      full_name: row?.full_name || '',
      app_role: row?.role || 'user',
      is_deactivated: row?.is_deactivated === true,
      last_login_at: row?.last_login_at || '',
      created_date: row?.created_date || membership.created_date || '',
      company_role: normalizeCompanyRole(membership.company_role) || 'member',
      company_role_label: normalizeCompanyRole(membership.company_role) || 'member',
      is_platform_owner: isOwnerRecord(row) || isOwnerEmail(membership.email),
      assigned_at: membership.assigned_at || '',
      assigned_by_email: membership.assigned_by_email || '',
    };
  }).sort((a: any, b: any) => {
    const rank = companyRoleRank(b.company_role) - companyRoleRank(a.company_role);
    if (rank !== 0) return rank;
    return String(a.full_name || a.email).localeCompare(String(b.full_name || b.email));
  });
}

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 2 });
    const body = await req.json().catch(() => ({}));
    const actor = await authenticateSignShopSession(base44, body?.session_token);
    if (!actor?.email) return fail('Authentication required', 401);

    const actorEmail = cleanEmail(actor.email);
    const platformOwner = isPlatformOwner(actor);

    let actorMembership: any = null;
    try {
      actorMembership = await loadMembership(base44, actorEmail);
    } catch (error: any) {
      return fail(String(error?.message || 'Company membership could not be verified'), Number(error?.status) || 409);
    }
    const actorContext = await resolveCompanyContext(base44, actor);
    const actorCompany = actorContext.company;
    const actorCompanyId = actorMembership?.company_id || actorCompany?.id || '';
    const actorRole = normalizeCompanyRole(actorMembership?.company_role) || normalizeCompanyRole(actor.company_role);
    const actorCanManage = platformOwner || canAdminCompany(actor, actorMembership);

    const action = String(body?.action || '').trim();
    const companies = await listCompanies(base44);

    // ---- any staff: where do I work? ----
    if (action === 'overview') {
      const staffCount = actorCompany ? (await listCompanyMemberships(base44, actorCompany.id)).length : 0;
      return Response.json({
        ok: true,
        is_platform_owner: platformOwner,
        can_manage: actorCanManage,
        company: publicCompany(actorCompany),
        membership: publicMembership(actorMembership),
        company_role: actorRole,
        company_role_label: actorRole,
        unassigned: actorContext.unassigned,
        company_suspended: String(actorCompany?.status || '') === 'suspended',
        staff_count: staffCount,
        company_count: companies.length,
        company_roles: [...COMPANY_ROLES],
      });
    }

    // ---- platform owner: every company ----
    if (action === 'list_companies') {
      if (!platformOwner) return fail('Only a platform owner can see every company.', 403);
      const memberships = await base44.asServiceRole.entities.CompanyMembership.list('-created_date', 2000).catch(() => []);
      const active = (Array.isArray(memberships) ? memberships : [])
        .filter((row: any) => String(row?.status || 'active') === 'active');
      const counts = new Map<string, number>();
      const owners = new Map<string, string[]>();
      for (const row of active) {
        const id = String(row?.company_id || '');
        counts.set(id, (counts.get(id) || 0) + 1);
        if (normalizeCompanyRole(row?.company_role) === 'owner') {
          owners.set(id, [...(owners.get(id) || []), cleanEmail(row?.email)]);
        }
      }
      return Response.json({
        ok: true,
        companies: companies.map((company: any) => ({
          ...publicCompany(company),
          staff_count: counts.get(company.id) || 0,
          owner_emails: owners.get(company.id) || [],
        })),
      });
    }

    if (action === 'create_company') {
      if (!platformOwner) return fail('Only a platform owner can create a company.', 403);
      const name = cleanText(body?.name, 120);
      if (!name) return fail('A company name is required.');
      const ownerEmail = cleanEmail(body?.owner_email);
      if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        return fail('A valid owner email is required to appoint the first owner.');
      }

      // Refuse up front: the owner must not already work for another company.
      const existingMembership = await loadMembership(base44, ownerEmail);
      if (existingMembership) {
        const currentName = companies.find((c: any) => c?.id === existingMembership.company_id)?.name || 'another company';
        return fail(`${ownerEmail} already belongs to ${currentName}. Move them first, or appoint a different owner.`, 409);
      }

      const company = await base44.asServiceRole.entities.Company.create({
        name,
        slug: await uniqueSlug(base44, name),
        status: 'active',
        is_default: companies.length === 0,
        contact_email: cleanEmail(body?.contact_email),
        owner_email: ownerEmail,
        created_by_email: actorEmail,
        notes: cleanText(body?.notes, 1000),
      });
      clearCompanyCache();

      const staff = await ensureStaffRow(base44, ownerEmail, body?.owner_name);
      if (staff.row?.is_deactivated === true) {
        await base44.asServiceRole.entities.AuthorizedEmail.update(staff.row.id, { is_deactivated: false }).catch(() => {});
      }
      await assignMembership(base44, {
        email: ownerEmail,
        company,
        role: 'owner',
        actorEmail,
        note: 'First owner appointed at company creation',
      });

      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'create',
        target_email: ownerEmail,
        company,
        detail: `Created company "${name}" and appointed ${ownerEmail} as owner`,
      });
      return Response.json({ ok: true, company: publicCompany(company) });
    }

    if (action === 'update_company') {
      if (!platformOwner) return fail('Only a platform owner can change a company.', 403);
      const companyId = cleanText(body?.company_id, 100);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('That company was not found.', 404);
      const patch: Record<string, unknown> = {};
      if (Object.prototype.hasOwnProperty.call(body, 'name')) {
        const name = cleanText(body?.name, 120);
        if (!name) return fail('A company name is required.');
        patch.name = name;
        patch.slug = await uniqueSlug(base44, name, company.id);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'contact_email')) patch.contact_email = cleanEmail(body?.contact_email);
      if (Object.prototype.hasOwnProperty.call(body, 'notes')) patch.notes = cleanText(body?.notes, 1000);
      if (Object.prototype.hasOwnProperty.call(body, 'status')) {
        const status = String(body?.status || '') === 'suspended' ? 'suspended' : 'active';
        patch.status = status;
        patch.suspended_at = status === 'suspended' ? new Date().toISOString() : '';
      }
      const updated = await base44.asServiceRole.entities.Company.update(company.id, patch);
      clearCompanyCache();
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'update',
        company: updated,
        detail: `Updated company ${Object.keys(patch).join(', ')}`,
      });
      return Response.json({ ok: true, company: publicCompany(updated) });
    }

    if (action === 'set_company_owner') {
      if (!platformOwner) return fail('Only a platform owner can appoint a company owner.', 403);
      const companyId = cleanText(body?.company_id, 100);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('That company was not found.', 404);
      const email = cleanEmail(body?.email);
      if (!email) return fail('An owner email is required.');
      const existing = await loadMembership(base44, email);
      if (existing && existing.company_id !== company.id) {
        return fail(`${email} already belongs to another company. Move them first.`, 409);
      }
      const staff = await ensureStaffRow(base44, email, body?.full_name);
      await assignMembership(base44, { email, company, role: 'owner', actorEmail, note: 'Appointed company owner' });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'appoint_owner',
        target_email: email,
        company,
        detail: `Appointed ${email} as owner of ${company.name}${staff.created ? ' (staff record created)' : ''}`,
      });
      return Response.json({ ok: true, company: publicCompany({ ...company, owner_email: email }) });
    }

    // ---- staff list for one company ----
    if (action === 'list_staff') {
      let companyId = cleanText(body?.company_id, 100);
      if (!platformOwner) {
        if (!actorCanManage || !actorCompanyId) return fail('Only a company owner or admin can manage this company’s staff.', 403);
        if (companyId && companyId !== actorCompanyId) {
          return fail('You can only manage staff inside your own company.', 403);
        }
        companyId = actorCompanyId;
      }
      if (!companyId) companyId = actorCompanyId;
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('That company was not found.', 404);
      return Response.json({
        ok: true,
        company: publicCompany(company),
        staff: await companyStaffRows(base44, company.id),
        can_manage: platformOwner || (actorCanManage && company.id === actorCompanyId),
        is_platform_owner: platformOwner,
        my_company_role: company.id === actorCompanyId ? actorRole : '',
      });
    }

    // ---- invite a staff member into a company ----
    if (action === 'invite_staff') {
      if (!actorCanManage) return fail('Only a company owner or admin can invite staff.', 403);
      const companyId = platformOwner ? (cleanText(body?.company_id, 100) || actorCompanyId) : actorCompanyId;
      const company = companies.find((c: any) => c?.id === companyId);
      if (!company) return fail('That company was not found.', 404);
      if (!platformOwner && company.id !== actorCompanyId) {
        return fail('You can only invite staff into your own company.', 403);
      }

      const email = cleanEmail(body?.email);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('A valid email address is required.');

      const role = normalizeCompanyRole(body?.company_role) || 'member';
      if (role === 'owner' && !platformOwner) {
        return fail('Only a platform owner can appoint a company owner.', 403);
      }
      if (!platformOwner && companyRoleRank(role) > companyRoleRank(actorRole)) {
        return fail('You cannot grant a company role above your own.', 403);
      }

      const existing = await loadMembership(base44, email);
      if (existing) {
        const currentName = companies.find((c: any) => c?.id === existing.company_id)?.name || 'another company';
        return fail(`${email} already belongs to ${currentName}. One person can only work for one company.`, 409);
      }

      const staff = await ensureStaffRow(base44, email, body?.full_name);
      if (staff.row?.is_deactivated === true) {
        return fail(`${email} has a deactivated staff account. Reactivate it before inviting them.`, 409);
      }

      await assignMembership(base44, {
        email,
        company,
        role,
        actorEmail,
        note: `Invited by ${actorEmail}`,
      });

      // Best-effort platform invitation; the staff record is the real grant.
      let inviteSent = false;
      try {
        const users: any = (base44.asServiceRole as any)?.users;
        if (users?.inviteUser) {
          await users.inviteUser(email, 'user');
          inviteSent = true;
        }
      } catch {
        inviteSent = false;
      }

      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'invite',
        target_email: email,
        company,
        detail: `Invited ${email} as ${role}${staff.created ? ' (staff record created)' : ''}`,
      });

      return Response.json({
        ok: true,
        invite_email_sent: inviteSent,
        staff: (await companyStaffRows(base44, company.id)).find((row: any) => row.email === email) || null,
      });
    }

    // ---- change a company role ----
    if (action === 'update_staff_role') {
      if (!actorCanManage) return fail('Only a company owner or admin can change company roles.', 403);
      const email = cleanEmail(body?.email);
      if (!email) return fail('A staff member is required.');
      const target = await loadMembership(base44, email);
      if (!target) return fail('That person has no company membership.', 404);

      const targetCompany = companies.find((c: any) => c?.id === target.company_id);
      if (!targetCompany) return fail('That company was not found.', 404);
      if (!platformOwner && targetCompany.id !== actorCompanyId) {
        return fail('You can only change roles inside your own company.', 403);
      }
      if (email === actorEmail) return fail('You cannot change your own company role.', 403);
      if (isOwnerEmail(email)) return fail('This account is anchored as a platform owner and cannot be changed here.', 409);

      const role = normalizeCompanyRole(body?.company_role);
      if (!role) return fail('Choose a valid company role.');
      if (role === 'owner' && !platformOwner) {
        return fail('Only a platform owner can appoint a company owner.', 403);
      }
      if (!platformOwner) {
        if (companyRoleRank(role) > companyRoleRank(actorRole)) {
          return fail('You cannot grant a company role above your own.', 403);
        }
        if (companyRoleRank(target.company_role) > companyRoleRank(actorRole)) {
          return fail('You cannot change a role above your own.', 403);
        }
      }

      // Never strand a company without an owner.
      if (normalizeCompanyRole(target.company_role) === 'owner' && role !== 'owner') {
        const peers = (await listCompanyMemberships(base44, targetCompany.id))
          .filter((row: any) => normalizeCompanyRole(row.company_role) === 'owner' && cleanEmail(row.email) !== email);
        if (peers.length === 0) {
          return fail('That person is the only owner of this company. Appoint another owner first.', 409);
        }
      }

      const saved = await assignMembership(base44, {
        email,
        company: targetCompany,
        role,
        actorEmail,
        allowMove: true,
        note: `Role changed from ${target.company_role || 'member'} to ${role}`,
      });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'change_role',
        target_email: email,
        company: targetCompany,
        detail: `${target.company_role || 'member'} → ${role}`,
      });
      return Response.json({ ok: true, membership: publicMembership(saved) });
    }

    // ---- deactivate / reactivate a staff account inside the company ----
    if (action === 'set_staff_active') {
      if (!actorCanManage) return fail('Only a company owner or admin can deactivate staff.', 403);
      const email = cleanEmail(body?.email);
      if (!email) return fail('A staff member is required.');
      if (email === actorEmail) return fail('You cannot deactivate your own account.', 403);
      if (isOwnerEmail(email)) return fail('This account is anchored as a platform owner and cannot be changed here.', 409);

      const target = await loadMembership(base44, email);
      if (!target) return fail('That person has no company membership.', 404);
      if (!platformOwner && target.company_id !== actorCompanyId) {
        return fail('You can only manage staff inside your own company.', 403);
      }
      if (!platformOwner && companyRoleRank(target.company_role) > companyRoleRank(actorRole)) {
        return fail('You cannot change an account above your own role.', 403);
      }

      const rows = await base44.asServiceRole.entities.AuthorizedEmail.filter({ email });
      if (!Array.isArray(rows) || rows.length !== 1) return fail('That staff record could not be resolved.', 404);
      const active = body?.active !== false;
      await base44.asServiceRole.entities.AuthorizedEmail.update(rows[0].id, { is_deactivated: !active });
      const company = companies.find((c: any) => c?.id === target.company_id);
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: active ? 'reactivate' : 'deactivate',
        target_email: email,
        company,
        detail: active ? 'Staff account reactivated' : 'Staff account deactivated',
      });
      return Response.json({ ok: true, active });
    }

    // ---- platform owner only: move a person between companies ----
    if (action === 'move_staff') {
      if (!platformOwner) return fail('Only a platform owner can move a person between companies.', 403);
      const email = cleanEmail(body?.email);
      const companyId = cleanText(body?.company_id, 100);
      const company = companies.find((c: any) => c?.id === companyId);
      if (!email) return fail('A staff member is required.');
      if (!company) return fail('That company was not found.', 404);
      const role = normalizeCompanyRole(body?.company_role) || 'member';
      const before = await loadMembership(base44, email);
      const staff = await ensureStaffRow(base44, email, body?.full_name);
      await assignMembership(base44, { email, company, role, actorEmail, allowMove: true, note: 'Moved by platform owner' });
      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'move',
        target_email: email,
        company,
        detail: `Moved from ${companies.find((c: any) => c?.id === before?.company_id)?.name || 'no company'} to ${company.name} as ${role}`,
      });
      return Response.json({ ok: true, staff: staff.row?.id ? { email, company_id: company.id, company_role: role } : null });
    }

    // ---- platform owner only: persist legacy staff into the default company ----
    if (action === 'backfill') {
      if (!platformOwner) return fail('Only a platform owner can run the company backfill.', 403);
      let company = defaultCompany(companies);
      let createdCompany = false;
      if (!company) {
        company = await base44.asServiceRole.entities.Company.create({
          name: cleanText(body?.company_name, 120) || 'My Company',
          slug: await uniqueSlug(base44, cleanText(body?.company_name, 120) || 'My Company'),
          status: 'active',
          is_default: true,
          created_by_email: actorEmail,
        });
        clearCompanyCache();
        createdCompany = true;
      }

      const staffRows = await base44.asServiceRole.entities.AuthorizedEmail.list('-created_date', 2000);
      const rows = Array.isArray(staffRows) ? staffRows : [];
      const memberships = await base44.asServiceRole.entities.CompanyMembership.list('-created_date', 2000).catch(() => []);
      const assigned = new Set((Array.isArray(memberships) ? memberships : [])
        .filter((row: any) => String(row?.status || 'active') === 'active')
        .map((row: any) => cleanEmail(row.email)));

      let created = 0;
      let skipped = 0;
      for (const row of rows) {
        const email = cleanEmail(row?.email);
        if (!email) continue;
        if (assigned.has(email)) { skipped += 1; continue; }
        const role = isOwnerRecord(row) ? 'owner' : (row?.role === 'admin' ? 'admin' : 'member');
        await assignMembership(base44, { email, company, role, actorEmail, note: 'Legacy staff adopted into the default company' })
          .then(() => { created += 1; })
          .catch(() => { skipped += 1; });
      }

      await auditCompany(base44, {
        actor_email: actorEmail,
        action: 'backfill',
        company,
        detail: `${created} staff assigned to ${company.name}${createdCompany ? ' (company created)' : ''}`,
      });
      return Response.json({
        ok: true,
        company: publicCompany(company),
        created_company: createdCompany,
        assigned: created,
        skipped,
        total_staff: rows.length,
      });
    }

    // ---- company audit trail ----
    if (action === 'audit_log') {
      let companyId = cleanText(body?.company_id, 100);
      if (!platformOwner) {
        if (!actorCanManage || !actorCompanyId) return fail('Only a company owner or admin can view this audit trail.', 403);
        companyId = actorCompanyId;
      }
      if (!companyId) companyId = actorCompanyId;
      if (!companyId) return fail('A company is required.', 400);
      const limit = Math.min(Math.max(Number(body?.limit) || 50, 1), 200);
      const logs = await base44.asServiceRole.entities.AdminAuditLog
        .filter({ company_id: companyId }, '-at', limit)
        .catch(() => []);
      return Response.json({
        ok: true,
        entries: (Array.isArray(logs) ? logs : []).map((row: any) => ({
          id: row.id,
          actor_email: row.actor_email || '',
          action: String(row.action || '').replace(/^company\./, ''),
          target_email: row.target_email || '',
          detail: row.detail || '',
          at: row.at || row.created_date || '',
        })),
      });
    }

    return fail('Unsupported company action.', 400);
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    if (status === 401) return fail('Authentication required', 401);
    if (status === 409) return fail(String(error?.message || 'Company data changed. Reload and try again.'), 409);
    if (status === 403) return fail(String(error?.message || 'Not permitted.'), 403);
    console.error('companyAdminAction error:', error);
    return fail('The company change could not be completed safely.', status === 503 ? 503 : 500);
  }
});