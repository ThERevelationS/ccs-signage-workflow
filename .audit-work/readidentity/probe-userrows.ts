// Dump full User rows for fred vs brett — find what distinguishes admin from non-admin beyond 'role'.
declare const base44: any;
const rows = await base44.entities.User.filter({});
const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
for (const u of items) {
  const { data, ...rest } = u;
  console.log(JSON.stringify(rest));
}
