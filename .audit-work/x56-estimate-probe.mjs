import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const read = async (entity, body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  return res.json().catch(() => null);
};
const d = await read('AllInOneEstimate', { op: 'filter', filter: {}, limit: 100 });
for (const e of (d?.items || [])) {
  if ((e.id || '').endsWith('cda9d0')) {
    console.log('FOUND', e.id, '|', e.estimate_number, '|', e.project_name, '| status', e.status);
  }
}
