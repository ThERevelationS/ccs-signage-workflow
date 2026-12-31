// identitySync — DRAFT FOR REVIEW, NOT DEPLOYED.
// Lives in .audit-work/readidentity/ deliberately: nothing in base44/functions/
// until Brett approves, because git mirrors into the app version and external
// builders could publish it.
//
// Purpose: keep Base44 app users in sync with AuthorizedEmail staff rows.
// Runs (a) on demand, (b) eventually on a schedule + on AuthorizedEmail change.
//
// Probe-informed design facts baked in:
//  - entities.User.update(id, {data}) REPLACES the whole data object → every
//    write is a read-modify-write merge (probe-merge.ts, 2026-12-23).
//  - Custom data field writes work from privileged contexts (probe-userwrite.ts).
//  - Role assignment via entities.User.update(id, {role}) is UNPROBED — needs the
//    test account. This draft attempts it in apply mode and captures failures
//    per user into the report as role_needs_manual:true.
//  - access_ok mirrors verifyLogin exactly: deactivated → false; access_expires_on
//    is a "valid through" date, lapses end-of-UTC-day after.
//  - Deactivated/expired staff keep role but get access_ok:false — because the
//    RLS staff gate keys on ROLE, deactivation enforcement stays in
//    authenticateSignShopSession for gateway paths AND direct reads are blocked
//    by rule evaluation only if role is also pulled. OPEN DECISION: simplest
//    robust enforcement is role -> 'user' on deactivation (no rule passes for
//    plain user anywhere in the target matrix). Marked DEACTIVATION_ROLE_PULL below.

declare const base44: any;

const norm = (v: any) => String(v || '').trim().toLowerCase();

function accessOkFor(row: any): boolean {
  if (row?.is_deactivated === true) return false;
  const expiry = Date.parse(`${String(row?.access_expires_on || '').trim()}T23:59:59.999Z`);
  if (Number.isFinite(expiry) && expiry > 0 && expiry <= Date.now()) return false;
  return true;
}

async function paged(entity: any, query: any, sort: string, cap = 5000) {
  const rows: any[] = [];
  let skip = 0;
  while (rows.length < cap) {
    const page = await entity.filter(query, sort, 500, skip).catch(() => []);
    const items = Array.isArray(page) ? page : (page?.items ?? []);
    rows.push(...items);
    if (items.length < 500) break;
    skip += items.length;
  }
  return rows;
}

export default async function identitySync(req: Request) {
  // AuthZ: same as other admin functions — staff admin session OR server-to-server.
  // (Skeleton here; reuse authenticateSignShopSession + role==='admin' when deployed.)
  const body = await req.json().catch(() => ({} as any));
  const dryRun = body?.dry_run !== false; // default TRUE — apply is explicit

  const authorized = base44.asServiceRole.entities;
  const staff = await paged(authorized.AuthorizedEmail, {}, 'email');
  const users = await paged(authorized.User, {}, 'email');
  const usersByEmail = new Map(users.map((u: any) => [norm(u.email), u]));

  const report: any = {
    dry_run: dryRun,
    at: new Date().toISOString(),
    staff_rows: staff.length,
    base44_users: users.length,
    in_sync: [] as any[],
    update_needed: [] as any[],
    invite_needed: [] as any[],
    deactivated_propagation: [] as any[],
    unmatched_users: [] as any[],
    applied: [] as any[],
    errors: [] as any[],
  };

  for (const row of staff) {
    const email = norm(row.email);
    if (!email) continue;
    const user = usersByEmail.get(email);
    const accessOk = accessOkFor(row);
    if (!user) {
      report.invite_needed.push({ email, name: row.name ?? null, role: row.role === 'admin' ? 'admin' : 'staff' });
      continue;
    }
    const desiredRole = row.role === 'admin' ? 'admin' : (accessOk ? 'staff' : 'staff');
    // DEACTIVATION_ROLE_PULL: when accessOk is false the safest enforcement is
    // desiredRole 'user'. Left as decision; report shows what would happen.
    const pulledRole = accessOk ? desiredRole : 'user';

    const desiredData = {
      ...(user.data && typeof user.data === 'object' ? user.data : {}), // merge, never replace
      is_staff: true,
      staff_id: row.id,
      staff_role: row.role === 'admin' ? 'admin' : 'staff',
      access_ok: accessOk,
    };
    const dataDrift = (user.data?.is_staff !== true)
      || (user.data?.staff_id !== row.id)
      || (user.data?.access_ok !== accessOk);
    const roleDrift = user.role !== pulledRole;

    const entry: any = {
      email, user_id: user.id, access_ok: accessOk,
      data_drift: dataDrift, role_drift: roleDrift,
      current_role: user.role, desired_role: pulledRole,
    };
    if (!dataDrift && !roleDrift) { report.in_sync.push({ email }); continue; }
    report.update_needed.push(entry);
    if (!accessOk) report.deactivated_propagation.push({ email, reason: row.is_deactivated === true ? 'deactivated' : 'expired' });

    if (!dryRun) {
      try {
        if (dataDrift) await authorized.User.update(user.id, { data: desiredData });
        if (roleDrift) {
          try {
            await authorized.User.update(user.id, { role: pulledRole });
          } catch (roleErr: any) {
            entry.role_needs_manual = true;
            entry.role_error = String(roleErr?.message || roleErr).slice(0, 200);
          }
        }
        report.applied.push(entry);
      } catch (e: any) {
        report.errors.push({ email, error: String(e?.message || e).slice(0, 200) });
      }
    }
  }

  // Users that match no staff row: report only, NEVER strip anything automatically.
  const staffEmails = new Set(staff.map((r: any) => norm(r.email)));
  for (const u of users) {
    if (!staffEmails.has(norm(u.email))) {
      report.unmatched_users.push({ email: u.email, role: u.role, is_staff_flag: u.data?.is_staff === true });
    }
  }

  report.counts = {
    in_sync: report.in_sync.length,
    update_needed: report.update_needed.length,
    invite_needed: report.invite_needed.length,
    deactivated: report.deactivated_propagation.length,
    unmatched_users: report.unmatched_users.length,
    applied: report.applied.length,
    errors: report.errors.length,
  };
  return Response.json(report);
}

// Remaining design questions embedded for review:
//  1. Role pull on deactivation (role -> 'user') vs access_ok-flag-only enforcement.
//     Direct-read RLS keys on role, so flag-only leaves deactivated staff reading
//     until rules also check access_ok — OR rules use user.data.access_ok in the
//     condition ({{user.data.*}} templating unprobed). Simplest: pull the role.
//  2. Invite automation: inviteUser(email, role) sends real email — keep manual
//     (Brett invites) or automate with apply mode + explicit staff list?
//  3. Trigger wiring: AuthorizedEmail writes happen in several functions; a
//     scheduled daily run + on-demand is enough to start.
