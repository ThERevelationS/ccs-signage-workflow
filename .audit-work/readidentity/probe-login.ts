declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
const out: any = {};
try {
  await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
  const me = await base44.auth.me().catch((e: any) => ({ me_error: String(e?.message || e).slice(0, 120) }));
  out.login = 'SUCCESS';
  out.me = me && !me.me_error ? { id: me.id, email: me.email, role: me.role } : me;
} catch (e: any) {
  out.login = 'FAILED';
  out.status = e?.status ?? e?.response?.status;
  out.error = String(e?.response?.data?.error || e?.response?.data?.message || e?.message || e).slice(0, 250);
}
console.log(JSON.stringify(out, null, 1));
