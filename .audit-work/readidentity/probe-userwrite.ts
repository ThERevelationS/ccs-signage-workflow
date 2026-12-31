// Probe: can a privileged context write custom User data fields via the entity API?
// Additive scratch field only; cleans up after itself. Never touches role.
declare const base44: any;
const out: any = { steps: [] };
const me = await base44.auth.me();
out.who = { id: me.id, email: me.email, role: me.role };
// 1. write scratch field
try {
  await base44.entities.User.update(me.id, { data: { ri_probe_field: 'probe-ok' } });
  out.steps.push({ write: 'accepted' });
} catch (e: any) {
  out.steps.push({ write: 'rejected', error: String(e?.message || e).slice(0, 200), status: e?.status ?? e?.response?.status });
}
// 2. read back
try {
  const rows = await base44.entities.User.filter({ id: me.id });
  const row = Array.isArray(rows) ? rows[0] : rows?.items?.[0];
  out.steps.push({ readback: row?.data?.ri_probe_field ?? '<absent>', data_keys: row?.data ? Object.keys(row.data) : null });
} catch (e: any) {
  out.steps.push({ readback_error: String(e?.message || e).slice(0, 200) });
}
// 3. cleanup attempt
try {
  await base44.entities.User.update(me.id, { data: { ri_probe_field: null } });
  out.steps.push({ cleanup: 'accepted' });
} catch (e: any) {
  out.steps.push({ cleanup: 'rejected', error: String(e?.message || e).slice(0, 150) });
}
console.log(JSON.stringify(out, null, 1));
