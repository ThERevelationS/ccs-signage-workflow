// THE pivotal read: fred carrying role 'timeclock_backend_only' reads Notification.
// Rows appearing = custom roles positively match user_condition = the entire
// role-based migration design is viable.
declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
const me = await base44.auth.me();
const out: any = { role_now: me.role };
try {
  const rows = await base44.entities.Notification.filter({}, null, 3);
  const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
  out.notification_rows = items.length;
} catch (e: any) {
  out.error = String(e?.message || '').slice(0, 120);
}
// control: MarkupCategory should still be empty (rule doesn't mention this role)
try {
  const rows2 = await base44.entities.MarkupCategory.filter({}, null, 3);
  const items2 = Array.isArray(rows2) ? rows2 : (rows2?.items ?? []);
  out.markup_control_rows = items2.length;
} catch (e: any) {
  out.control_error = String(e?.message || '').slice(0, 80);
}
console.log(JSON.stringify(out));
