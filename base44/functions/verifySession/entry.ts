import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { authenticateSignShopSession, signShopSessionPayload, signShopSessionTokenHash } from '../../shared/signShopSession.ts';
import { applyOwnerCapabilities, roleLabelFor } from '../../shared/ownerRole.ts';
import { assertCompanyActive, resolveCompanyContext } from '../../shared/companyScope.ts';
import { withEmployeeAccessReads } from '../../shared/employeeAccessReads.ts';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

// One identity shape for every path (staff password login, platform bootstrap)
// so the client always sees the same fields — including the owner tier.
function sessionUser(user: any, usernameFallback?: string) {
  const row = applyOwnerCapabilities({ ...(user || {}) }) as any;
  return {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    username: row.username || usernameFallback,
    role: row.role,
    sales_roles: row.sales_roles,
    can_import_export: row.can_import_export,
    can_order_export: row.role === 'admin' && row.can_order_export === true,
    can_view_resources: row.can_view_resources,
    can_approve_quotes: row.can_approve_quotes === true,
    order_form_filter: row.order_form_filter,
    is_full_admin: row.is_full_admin === true,
    is_owner: row.is_owner === true,
    role_label: roleLabelFor(row),
    // One company per person — the single company this staff record works for.
    company_id: row.company_id || "",
    company_name: row.company_name || "",
    company_role: row.company_role || "",
    company_status: row.company_status || "",
    company_unassigned: row.company_unassigned === true,
    is_platform_owner: row.is_platform_owner === true || row.is_owner === true,
    admin_permissions: row.admin_permissions && typeof row.admin_permissions === "object" && !Array.isArray(row.admin_permissions) ? row.admin_permissions : {},
  };
}

// The app signs people in through the platform. Once the platform identity is
// verified, the matching staff record is resolved by email and its staff
// session is minted here — the old separate username/password prompt never
// has to appear. Only the caller's own email can be adopted, so a session can
// never be minted for someone else.
async function bootstrapFromPlatformIdentity(base44: any) {
  let me: any = null;
  try {
    me = await base44.auth.me();
  } catch {
    me = null;
  }
  const email = String(me?.email || '').trim().toLowerCase();
  if (!email) {
    return Response.json({ valid: false, error: 'Sign in required' }, { status: 401 });
  }

  const rows = await base44.asServiceRole.entities.AuthorizedEmail.filter({ email });
  if (!Array.isArray(rows)) {
    return Response.json({ valid: false, error: 'Staff identity could not be read' }, { status: 503 });
  }
  if (rows.length === 0) {
    return Response.json({ valid: false, not_linked: true, error: 'This sign-in is not linked to a staff account yet.' }, { status: 403 });
  }
  if (rows.length !== 1) {
    return Response.json({ valid: false, error: 'Staff identity could not be verified uniquely' }, { status: 409 });
  }

  const row = rows[0];
  if (row.is_deactivated === true || row.is_active === false) {
    return Response.json({ valid: false, error: 'This staff account is deactivated.' }, { status: 403 });
  }
  const accessExpiry = Date.parse(`${String(row.access_expires_on || '').trim()}T23:59:59.999Z`);
  if (Number.isFinite(accessExpiry) && accessExpiry > 0 && accessExpiry <= Date.now()) {
    return Response.json({ valid: false, error: 'This staff account access has expired.' }, { status: 403 });
  }

  // One company per person: resolve the staff record's single company and
  // refuse a suspended company before a session is minted.
  const staffRow = applyOwnerCapabilities({ ...row });
  const companyContext = await resolveCompanyContext(base44, staffRow);
  try {
    assertCompanyActive(companyContext);
  } catch (error: any) {
    return Response.json({ valid: false, error: error?.message || 'This company workspace is suspended.' }, { status: 403 });
  }
  Object.assign(staffRow, {
    company_id: companyContext.company?.id || '',
    company_name: companyContext.company?.name || '',
    company_role: companyContext.company_role || '',
    company_status: companyContext.company?.status || '',
    company_unassigned: companyContext.unassigned === true,
    is_platform_owner: companyContext.is_platform_owner === true,
  });

  const iat = Date.now();
  const payload = { email: row.email, username: row.username, role: row.role || 'user', iat, exp: iat + SESSION_TTL_MS };
  let token: string;
  try {
    token = await signShopSessionPayload(payload);
  } catch {
    return Response.json({ valid: false, error: 'Session signing is unavailable' }, { status: 503 });
  }

  try {
    await base44.asServiceRole.entities.UserSession.create({
      user_email: row.email,
      token_hash: await signShopSessionTokenHash(token),
      created_at: new Date().toISOString(),
      expires_at: new Date(payload.exp).toISOString(),
    });
  } catch {
    // Session stamping is best-effort — it must never block a verified sign-in.
  }

  return Response.json({ valid: true, token, bootstrapped: true, user: sessionUser(staffRow) });
}

function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  return atob(str);
}

Deno.serve(async (req) => {
  try {
    const body = await req.json();
    const { token } = body || {};
    const base44 = withEntityRateLimitRetry(withEmployeeAccessReads(createClientFromRequest(req)), { maxRetries: 1 });
    const action = String(body?.action || '');

    // 'bootstrap': adopt the platform sign-in instead of asking for a second
    // username/password. Resolves the caller's own staff record by email.
    if (action === 'bootstrap') {
      return await bootstrapFromPlatformIdentity(base44);
    }

    if (!token) {
      return Response.json({ valid: false, error: 'No token provided' }, { status: 400 });
    }

    // action === 'logout': revoke the server-side session (not just the
    // client token) by bumping session_not_before past this token's issue.
    const isLogout = action === 'logout';
    let user;
    try {
      user = await authenticateSignShopSession(base44, token);
    } catch (authError) {
      const status = Number(authError?.status || 500);
      if (status === 503) console.error('verifySession session authentication service is unavailable');
      const safeStatus = [401, 409, 429, 503].includes(status) ? status : 500;
      return Response.json({
        valid: false,
        ...([429, 503].includes(safeStatus) ? { retry_later: true } : {}),
        error: safeStatus === 409 ? 'User identity could not be verified uniquely' :
          safeStatus === 401 ? 'Session is invalid, expired, or revoked' :
          'Session verification service is unavailable',
      }, { status: safeStatus });
    }

    // Authentication above verifies the signed payload. Decode only to preserve
    // the legacy username fallback when the AuthorizedEmail record has none.
    let payload = {};
    try {
      payload = JSON.parse(b64urlDecode(String(token).split('.')[0] || ''));
    } catch {
      // The shared verifier already validated this payload; keep a safe fallback.
    }

    if (isLogout) {
      let logoutWarning = "";
      await base44.asServiceRole.entities.AuthorizedEmail.update(user.id, {
        session_not_before: new Date().toISOString(),
      }).catch((e) => { logoutWarning = String(e?.message || e); return null; });
      return Response.json({ valid: true, logged_out: true, logout_warning: logoutWarning || undefined });
    }
    return Response.json({ valid: true, user: sessionUser(user, payload.username) });
  } catch (error) {
    const status = Number(error?.status || error?.response?.status || 500);
    if (status === 429 || status === 503) {
      return Response.json({ valid: false, retry_later: true, error: 'Session verification is busy. Try again in a moment.' }, { status });
    }
    console.error('verifySession error:', error);
    return Response.json({ valid: false, error: 'Session verification could not be completed safely' }, { status: 500 });
  }
});