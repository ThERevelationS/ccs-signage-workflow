// Continuous direct-read loop as fred: logs in once, then reads MarkupCategory
// (rule: role admin+user) every 4s. While fred is role 'staff' reads come back
// empty; if flipped to 'user' rows appear. Run in background; the flip happens
// in a separate privileged exec. Answers: does a role change apply to an
// existing token immediately, and does RLS evaluate custom roles live?
declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
const me = await base44.auth.me();
console.log('loop start | role at login:', me.role);
for (let i = 0; i < 40; i++) {
  try {
    const rows = await base44.entities.MarkupCategory.filter({}, null, 5);
    const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
    console.log(`t+${i * 4}s rows=${items.length}`);
  } catch (e: any) {
    console.log(`t+${i * 4}s ERROR ${e?.status ?? e?.response?.status ?? ''} ${String(e?.message || '').slice(0, 60)}`);
  }
  await new Promise(r => setTimeout(r, 4000));
}
console.log('loop end');
