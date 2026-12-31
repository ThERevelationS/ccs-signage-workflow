// Flip fred to admin, then read back state. Read test happens in separate non-privileged exec.
declare const base44: any;
const rows = await base44.entities.User.filter({ email: 'fred56@gmail.com' });
const fred = (Array.isArray(rows) ? rows : rows?.items ?? [])[0];
await base44.entities.User.update(fred.id, { role: 'admin' });
const after = await base44.entities.User.filter({ id: fred.id });
const row = (Array.isArray(after) ? after : after?.items ?? [])[0];
console.log(JSON.stringify({ role: row.role, _app_role: row._app_role }));
