declare const base44: any;
const rows = await base44.entities.AuthorizedEmail.filter({}, 'email', 500);
const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
console.log(JSON.stringify({
  total: items.length,
  rows: items.map((r: any) => ({ email: r.email, username: r.username, role: r.role, deact: r.is_deactivated === true, company: r.company_id || null }))
}, null, 1).slice(0, 2500));
