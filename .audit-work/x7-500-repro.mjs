// reproduce the SalesHome inventoryPartRequestAction 500
import { readFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const URL = 'https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction';
const call = async (body) => {
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }) });
  const text = await res.text();
  return { status: res.status, body: text.slice(0, 220) };
};
for (const action of ['list_mine', 'list_pending']) {
  for (let i = 0; i < 3; i++) {
    const r = await call({ action });
    console.log(action, 'attempt', i + 1, '→', r.status, r.body.slice(0, 140));
    if (i < 2) await new Promise(rr => setTimeout(rr, 8000));
  }
}
