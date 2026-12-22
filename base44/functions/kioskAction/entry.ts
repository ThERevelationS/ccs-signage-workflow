import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { resolveFleetStaffUser } from '../../shared/fleetStaffSession.ts';
import {
  DEFAULT_KIOSK_OPERATIONS,
  DEFAULT_KIOSK_PAGES,
  generateKioskKey,
  hashKioskKey,
  kioskKeyPreview,
  normalizeOperations,
  normalizePages,
  publicKioskDevice,
  resolveKioskPrincipal,
} from '../../shared/kioskAccess.ts';

// Single control point for kiosk devices.
//   Device actions (no staff session, key only): validate
//   Admin actions (staff session, admin role):  getSetup, savePolicy,
//                                               issueDevice, rotateDevice,
//                                               revokeDevice, saveCompany
// A kiosk key is deliberately accepted NOWHERE else: every other function
// requires a staff session, so a kiosk can never reach a capability its policy
// does not list.

// Kiosk devices belong to exactly one company. The actor's own company wins so
// an administrator of company A never reads or issues devices for company B.
async function ensureCompany(base44: any, companyId?: string) {
  if (companyId) {
    const own = await base44.asServiceRole.entities.Company
      .get(companyId)
      .catch((error: any) => (Number(error?.status) === 404 ? null : Promise.reject(error)));
    if (own) return own;
  }
  const companies = await base44.asServiceRole.entities.Company.list('-created_date', 1);
  if (Array.isArray(companies) && companies.length > 0) return companies[0];
  return await base44.asServiceRole.entities.Company.create({
    name: 'My Company',
    slug: 'default',
    status: 'active',
    is_default: true,
  });
}

async function ensurePolicy(base44: any, companyId: string) {
  const rows = await base44.asServiceRole.entities.KioskPolicy.filter({ company_id: companyId });
  if (Array.isArray(rows) && rows.length > 0) return rows[0];
  return await base44.asServiceRole.entities.KioskPolicy.create({
    company_id: companyId,
    name: 'Shop floor kiosk',
    allowed_pages: DEFAULT_KIOSK_PAGES,
    allowed_operations: DEFAULT_KIOSK_OPERATIONS,
    status: 'active',
  });
}

function policyView(policy: any) {
  return {
    id: policy?.id || '',
    name: policy?.name || 'Shop floor kiosk',
    allowed_pages: normalizePages(policy?.allowed_pages),
    allowed_operations: normalizeOperations(policy?.allowed_operations),
    status: policy?.status === 'disabled' ? 'disabled' : 'active',
    last_saved_at: policy?.last_saved_at || '',
  };
}

function companyView(company: any) {
  return {
    id: company?.id || '',
    name: company?.name || '',
    status: company?.status || 'active',
  };
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '').trim();

    // ---- device-side: is this key still good, and what may it do? ----
    if (action === 'validate') {
      const principal = await resolveKioskPrincipal(base44, body?.kiosk_key);
      // `ok` is the only success signal — a refused device still comes back
      // with its row attached, which must never be read as authorization.
      if (!principal?.ok || !principal?.device) {
        return Response.json({
          active: false,
          reason: principal?.reason === 'revoked' ? 'revoked' : 'invalid',
          device: publicKioskDevice(principal?.device),
          message: principal?.reason === 'revoked'
            ? 'Kiosk access for this device was revoked.'
            : 'That access key is not valid.',
        });
      }
      // Best-effort liveness stamp; never blocks or fails the answer.
      await base44.asServiceRole.entities.KioskDevice
        .update(principal.device.id, { last_seen_at: new Date().toISOString() })
        .catch(() => {});
      return Response.json({
        active: true,
        device: publicKioskDevice(principal.device),
        policy: { name: principal.policy?.name || 'Shop floor kiosk' },
        pages: principal.pages,
        operations: principal.operations,
      });
    }

    // ---- everything below is administrative ----
    const user = await resolveFleetStaffUser(base44, body?.session_token);
    if (!user?.email) return Response.json({ error: 'Authentication required' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Only administrators can manage kiosk access.' }, { status: 403 });
    }

    const company = await ensureCompany(base44, user.company_id);
    const policy = await ensurePolicy(base44, company.id);

    if (action === 'getSetup') {
      const devices = await base44.asServiceRole.entities.KioskDevice.filter({ company_id: company.id }, '-created_date', 200);
      return Response.json({
        policy: policyView(policy),
        company: companyView(company),
        devices: (Array.isArray(devices) ? devices : []).map(publicKioskDevice),
      });
    }

    if (action === 'savePolicy') {
      const incoming = body?.policy && typeof body.policy === 'object' ? body.policy : {};
      const pages = normalizePages(incoming.allowed_pages);
      const operations = normalizeOperations(incoming.allowed_operations);
      const updated = await base44.asServiceRole.entities.KioskPolicy.update(policy.id, {
        name: String(incoming.name || policy.name || 'Shop floor kiosk').slice(0, 120),
        allowed_pages: pages,
        allowed_operations: operations,
        status: incoming.status === 'disabled' ? 'disabled' : 'active',
        updated_by_email: user.email,
        updated_by_name: user.full_name || '',
        last_saved_at: new Date().toISOString(),
      });
      return Response.json({ success: true, policy: policyView(updated) });
    }

    if (action === 'saveCompany') {
      const incoming = body?.company && typeof body.company === 'object' ? body.company : {};
      const name = String(incoming.name || '').trim();
      if (!name) return Response.json({ error: 'Company name is required.' }, { status: 400 });
      const updated = await base44.asServiceRole.entities.Company.update(company.id, {
        name: name.slice(0, 120),
        status: incoming.status === 'suspended' ? 'suspended' : 'active',
      });
      return Response.json({ success: true, company: companyView(updated) });
    }

    if (action === 'issueDevice') {
      const label = String(body?.label || 'Kiosk device').trim().slice(0, 80) || 'Kiosk device';
      const accessKey = generateKioskKey();
      const device = await base44.asServiceRole.entities.KioskDevice.create({
        company_id: company.id,
        label,
        token_hash: await hashKioskKey(accessKey),
        key_preview: kioskKeyPreview(accessKey),
        device_status: 'active',
        policy_id: policy.id,
        created_by_email: user.email,
      });
      const devices = await base44.asServiceRole.entities.KioskDevice.filter({ company_id: company.id }, '-created_date', 200);
      return Response.json({
        success: true,
        access_key: accessKey,
        device: publicKioskDevice(device),
        devices: (Array.isArray(devices) ? devices : []).map(publicKioskDevice),
      });
    }

    if (action === 'rotateDevice' || action === 'revokeDevice') {
      const deviceId = String(body?.device_id || '').trim();
      if (!deviceId) return Response.json({ error: 'A device is required.' }, { status: 400 });
      const device = await base44.asServiceRole.entities.KioskDevice
        .get(deviceId)
        .catch((error: any) => (Number(error?.status) === 404 ? null : Promise.reject(error)));
      if (!device) return Response.json({ error: 'That kiosk device was not found.' }, { status: 404 });
      if (device.company_id && device.company_id !== company.id) {
        return Response.json({ error: 'That kiosk device belongs to another company.' }, { status: 403 });
      }

      if (action === 'revokeDevice') {
        const updated = await base44.asServiceRole.entities.KioskDevice.update(device.id, {
          device_status: 'revoked',
          revoked_at: new Date().toISOString(),
          revoked_by: user.email,
        });
        return Response.json({ success: true, device: publicKioskDevice(updated) });
      }

      const accessKey = generateKioskKey();
      const updated = await base44.asServiceRole.entities.KioskDevice.update(device.id, {
        token_hash: await hashKioskKey(accessKey),
        key_preview: kioskKeyPreview(accessKey),
        device_status: 'active',
        revoked_at: '',
        revoked_by: '',
      });
      return Response.json({ success: true, access_key: accessKey, device: publicKioskDevice(updated) });
    }

    return Response.json({ error: 'Unknown kiosk action.' }, { status: 400 });
  } catch (error: any) {
    const status = Number(error?.status || error?.response?.status || 500);
    if ([400, 401, 403, 404].includes(status)) {
      return Response.json({ error: error?.message || 'Kiosk request failed.' }, { status });
    }
    console.error('kioskAction error:', error);
    return Response.json({ error: 'Kiosk request failed. Try again.' }, { status: 500 });
  }
});