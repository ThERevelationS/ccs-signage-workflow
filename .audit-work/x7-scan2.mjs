import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const call = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
// try the filter contract variants
for (const variant of [
  { entity: 'BuilderPart', op: 'filter', query: {}, limit: 5 },
  { entity: 'BuilderPart', op: 'list', limit: 5 },
  { entity: 'BuilderPart', filter: {}, limit: 5 },
]) {
  const r = await call({ ...variant, cursor: 'p' + Date.now() });
  const items = r.data?.items || r.data?.records || [];
  console.log(JSON.stringify(variant).slice(0, 60), '→', r.status, 'items', items.length, 'keys', r.data ? Object.keys(r.data).slice(0, 5).join(',') : 'none');
  if (items.length) {
    console.log('sample:', JSON.stringify({ keys: Object.keys(items[0]).slice(0, 12) }).slice(0, 200));
    break;
  }
}
