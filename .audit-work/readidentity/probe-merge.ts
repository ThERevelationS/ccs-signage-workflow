// Probe: merge-vs-replace semantics of User.update data writes.
declare const base44: any;
const me = await base44.auth.me();
await base44.entities.User.update(me.id, { data: { ri_probe_a: '1' } });
await base44.entities.User.update(me.id, { data: { ri_probe_b: '2' } });
const rows = await base44.entities.User.filter({ id: me.id });
const row = Array.isArray(rows) ? rows[0] : rows?.items?.[0];
const keys = row?.data ? Object.keys(row.data).filter((k: string) => k.startsWith('ri_probe')) : [];
// cleanup both
await base44.entities.User.update(me.id, { data: { ri_probe_a: null, ri_probe_b: null } });
console.log(JSON.stringify({ after_two_writes: keys, verdict: keys.includes('ri_probe_a') && keys.includes('ri_probe_b') ? 'MERGE' : keys.includes('ri_probe_b') ? 'REPLACE' : 'UNCLEAR' }));
