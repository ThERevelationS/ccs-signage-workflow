declare const base44: any;
const rows = await base44.entities.User.list('-created_date', 100);
const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
console.log(JSON.stringify(items.map((u: any) => ({ id: u.id, email: u.email, role: u.role, created: u.created_date }))));
