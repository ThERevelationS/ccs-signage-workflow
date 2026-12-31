// Probe A: can a privileged context assign roles at all? Flip fred to 'user'.
declare const base44: any;
const rows = await base44.entities.User.filter({ email: 'fred56@gmail.com' });
const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
const fred = items[0];
if (!fred) { console.log('fred not found'); throw new Error('stop'); }
const out: any = { before: fred.role };
try {
  await base44.entities.User.update(fred.id, { role: 'user' });
  out.write = 'accepted';
} catch (e: any) {
  out.write = 'rejected';
  out.error = String(e?.response?.data?.error || e?.message || e).slice(0, 200);
}
const after = await base44.entities.User.filter({ id: fred.id });
const afterRow = (Array.isArray(after) ? after : after?.items ?? [])[0];
out.after = afterRow?.role;
console.log(JSON.stringify(out));
