declare const base44: any;
const out: any = {};
for (const ent of ['CompanyMembership', 'Company']) {
  try {
    const rows = await base44.entities[ent].filter({}, null, 500);
    const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
    out[ent] = { total: items.length, sample: items.slice(0, 6).map((r: any) => { const { id, ...rest } = r; const slim: any = {}; for (const k of Object.keys(rest).slice(0, 10)) slim[k] = typeof rest[k] === 'string' ? rest[k].slice(0, 40) : rest[k]; return slim; }) };
  } catch (e: any) {
    out[ent] = { error: String(e?.message || e).slice(0, 150) };
  }
}
console.log(JSON.stringify(out, null, 1).slice(0, 3000));
