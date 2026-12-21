import { readFileSync, writeFileSync } from 'node:fs';
const token = readFileSync('D:/DevinProjects/ccs-signage-workflow-clean/.permit-token.txt', 'utf8').trim().split('\n')[0].trim();
const call = async (body) => {
  const res = await fetch('https://clay-flow-signage-suite-387da97c.base44.app/api/functions/inventoryPartRequestAction', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...body }),
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const mine = await call({ action: 'list_mine' });
writeFileSync('.audit-work/x7-list-mine.json', JSON.stringify(mine, null, 1));
console.log('mine count', mine.data?.requests?.length, 'next_offset', mine.data?.next_offset);
for (const r of mine.data?.requests || []) {
  console.log('-', r.id?.slice(-6), r.status, r.requested_at, '|', r.proposed?.name, '| evidence rows:', (r.price_evidence || []).length, '| source part:', (r.source_builder_part_id || '').slice(-6) || 'standalone', '| reviewer:', r.reviewer_email || '-');
}
const pending = await call({ action: 'list_pending' });
console.log('pending count', pending.data?.requests?.length ?? pending.data?.error);
