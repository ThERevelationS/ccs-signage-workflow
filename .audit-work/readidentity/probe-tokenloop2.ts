// Token freshness, clean version: fred starts as timeclock_backend_only and
// READS Notification (rows appear). Mid-loop he is flipped to 'staff' — if rows
// keep appearing, tokens freeze role; if they vanish, tokens track live.
declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
console.log('loop2 start | role at login: timeclock_backend_only (expected)');
for (let i = 0; i < 30; i++) {
  try {
    const rows = await base44.entities.Notification.filter({}, null, 3);
    const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
    console.log(`t+${i * 4}s rows=${items.length}`);
  } catch (e: any) {
    console.log(`t+${i * 4}s ERROR ${String(e?.message || '').slice(0, 50)}`);
  }
  await new Promise(r => setTimeout(r, 4000));
}
console.log('loop2 end');
