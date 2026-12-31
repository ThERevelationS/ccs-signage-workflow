// Parity harness — DIRECT side. Runs inside `npx base44 exec` (user-scoped,
// NO --privileged: the point is to read with the user's own allowance and RLS
// posture). Writes the captured rows to parity-direct-<label>.json for
// comparison against the gateway read of the same person.
//
// Usage (Git Bash):
//   PARITY_ENTITIES=AllInOneEstimate,Announcement PARITY_LABEL=admin \
//     npx base44@latest exec --app-id 68dfcc5e57bbbc35387da97c \
//     < .audit-work/readidentity/parity-direct.ts

declare const base44: any;

const env = (globalThis as any).process?.env || {};
const entities = String(env.PARITY_ENTITIES || 'Announcement').split(',').map((s: string) => s.trim()).filter(Boolean);
const limit = parseInt(env.PARITY_LIMIT || '50', 10);
const label = env.PARITY_LABEL || 'user';
const sort = env.PARITY_SORT || '-created_date';

const out: any = {
  captured_at: new Date().toISOString(),
  label,
  sort,
  limit,
  entities: {},
};

let me: any = null;
try { me = await base44.auth.me(); } catch (e: any) { out.me_error = String(e?.message || e).slice(0, 200); }
out.who = me ? { id: me.id, email: me.email, role: me.role } : null;

for (const entity of entities) {
  const rec: any = { ok: false };
  try {
    const rows = await base44.entities[entity].filter({}, sort, limit);
    rec.ok = true;
    rec.rows = Array.isArray(rows) ? rows : (rows?.items ?? []);
    rec.count = rec.rows.length;
  } catch (e: any) {
    rec.error = String(e?.message || e).slice(0, 300);
    rec.status = e?.status ?? e?.response?.status ?? null;
  }
  out.entities[entity] = rec;
}

const fs = await import('node:fs');
const file = `D:/DevinProjects/ccs-deploy-tip/.audit-work/readidentity/parity-direct-${label}.json`;
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(JSON.stringify({
  wrote: file,
  who: out.who,
  entities: Object.fromEntries(Object.entries(out.entities).map(([k, v]: any) => [k, v.ok ? v.count : `ERR:${v.status ?? v.error?.slice(0, 60)}`])),
}));
