import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const GW = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/staffDataRead';
const read = async (entity, body) => {
  const res = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, entity, ...body }) });
  const text = await res.text();
  return { status: res.status, text };
};
const part = await read('BuilderPart', { op: 'get', id: '6b2957a36f8b6daf1922b1a7' });
console.log('PART RAW', part.status, part.text.slice(0, 700));
const inv = await read('FoundationInventory', { op: 'get', id: null, filter: { material_name: 'ZZ X7 QA Bagged Concrete (do not use)' }, limit: 3 });
console.log('INV BY NAME', inv.status, inv.text.slice(0, 500));
