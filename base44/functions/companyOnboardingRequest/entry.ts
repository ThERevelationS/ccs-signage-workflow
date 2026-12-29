import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';
import { withEntityRateLimitRetry } from '../../shared/entityRateLimitRetry.ts';
import { cleanEmail, cleanText, companyFail as fail, defaultOnboardingPackages } from '../../shared/companyScope.ts';

// Public owner registration. A prospective company owner fills in this form;
// the platform team picks the request up in the platform console, collects the
// company's data packages, and approves it into a real company.
//
// No sign-in is required — this is the front door for a company that does not
// have an account yet. Reads are limited to the status of one request the
// caller already knows the id and email of.

const SOURCES = ['new_company', 'corebridge', 'signagent', 'smartsheet', 'cyrious', 'other'];
const OPEN_STATUSES = ['requested', 'reviewing', 'approved', 'data_collection', 'importing', 'live'];

// Abuse guards. The per-email limit below is not enough on its own — the email
// comes from the caller, so a script can rotate it. A connection-keyed limit
// bounds one source, and a durable hourly ceiling on the whole endpoint bounds
// how many registrations can ever be written, whatever the caller sends.
const SUBMIT_WINDOW_MS = 60 * 60 * 1000;
const SUBMIT_PER_CONNECTION = 5;
const SUBMIT_PER_HOUR = 30;
const submitHits = new Map<string, number[]>();
function connectionAllowed(key: string): boolean {
  const at = Date.now();
  const hits = (submitHits.get(key) || []).filter((t) => at - t < SUBMIT_WINDOW_MS);
  if (hits.length >= SUBMIT_PER_CONNECTION) {
    submitHits.set(key, hits);
    return false;
  }
  hits.push(at);
  submitHits.set(key, hits);
  if (submitHits.size > 500) {
    for (const [k, v] of submitHits) if (!v.some((t) => at - t < SUBMIT_WINDOW_MS)) submitHits.delete(k);
  }
  return true;
}
const callerKey = (req: Request) =>
  String(req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  || String(req.headers.get('x-real-ip') || '').trim()
  || 'unknown';

Deno.serve(async (req) => {
  try {
    const base44 = withEntityRateLimitRetry(createClientFromRequest(req), { maxRetries: 2 });
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || 'submit').trim();
    const Onboarding = base44.asServiceRole.entities.CompanyOnboarding;

    if (action === 'status') {
      const id = cleanText(body?.request_id, 100);
      const email = cleanEmail(body?.email);
      if (!id || !email) return fail('A request id and email are required.');
      const row = await Onboarding.get(id).catch(() => null);
      if (!row || cleanEmail(row.owner_email) !== email) return fail('That registration was not found.', 404);
      return Response.json({
        ok: true,
        status: row.status || 'requested',
        company_name: row.company_name || '',
        data_packages: Array.isArray(row.data_packages)
          ? row.data_packages.map((item: any) => ({
              key: item?.key || '',
              label: item?.label || '',
              status: item?.status || 'pending',
              notes: item?.notes || '',
            }))
          : [],
      });
    }

    if (action !== 'submit') return fail('Unsupported action.');

    const companyName = cleanText(body?.company_name, 160);
    const ownerEmail = cleanEmail(body?.owner_email);
    const ownerName = cleanText(body?.owner_full_name, 200);
    if (!companyName) return fail('Please enter your company name.');
    if (!ownerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return fail('Please enter a valid email address.');
    if (!ownerName) return fail('Please enter your full name.');

    // Cheap guards first: one connection, then the whole endpoint per hour.
    if (!connectionAllowed(callerKey(req))) {
      return fail('Too many registration attempts from this connection. Please try again later.', 429);
    }
    const lastHour = await Onboarding.filter(
      { created_date: { $gte: new Date(Date.now() - SUBMIT_WINDOW_MS).toISOString() } },
      '-created_date', SUBMIT_PER_HOUR + 1,
    ).catch(() => []);
    if ((Array.isArray(lastHour) ? lastHour : []).length >= SUBMIT_PER_HOUR) {
      return fail('We are receiving a lot of registrations right now. Please try again in a little while.', 429);
    }

    // Already in the pipeline? Point them at the existing request instead of
    // creating a duplicate.
    const existing = await Onboarding.filter({ owner_email: ownerEmail }).catch(() => []);
    const open = (Array.isArray(existing) ? existing : [])
      .find((row: any) => OPEN_STATUSES.includes(String(row?.status || 'requested')));
    if (open) {
      return Response.json({ ok: true, duplicate: true, request_id: open.id, status: open.status || 'requested' });
    }

    // Light abuse guard: a handful of attempts per email per hour.
    const recent = (Array.isArray(existing) ? existing : []).filter((row: any) => {
      const created = Date.parse(String(row?.created_date || ''));
      return Number.isFinite(created) && created > Date.now() - 60 * 60 * 1000;
    });
    if (recent.length >= 3) return fail('We already have your registration. Please wait for the team to reach out.', 429);

    const created = await Onboarding.create({
      company_name: companyName,
      owner_email: ownerEmail,
      owner_full_name: ownerName,
      owner_phone: cleanText(body?.owner_phone, 60),
      website: cleanText(body?.website, 300),
      source: SOURCES.includes(String(body?.source)) ? String(body.source) : 'new_company',
      source_software: cleanText(body?.source_software, 200),
      status: 'requested',
      data_packages: defaultOnboardingPackages(),
      notes: cleanText(body?.notes, 2000),
      request_source: 'self_registration',
      requested_by_email: ownerEmail,
    });

    return Response.json({ ok: true, request_id: created.id, status: 'requested' });
  } catch (error: any) {
    const status = Number(error?.status) || 500;
    if (status === 429) return fail('Too many attempts. Please try again later.', 429);
    console.error('companyOnboardingRequest error:', error);
    return fail('Your registration could not be submitted. Please try again.', status === 503 ? 503 : 500);
  }
});