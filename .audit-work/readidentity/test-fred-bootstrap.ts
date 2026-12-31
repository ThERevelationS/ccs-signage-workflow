// End-to-end: sign in as fred56 (switches the client token), then run the exact
// bootstrap call the app makes on sign-in.
declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
const out: any = { steps: [] };
try {
  await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
  out.steps.push({ login: 'SUCCESS' });
} catch (e: any) {
  out.steps.push({ login: 'FAILED', error: String(e?.response?.data?.error || e?.message || e).slice(0, 200) });
  console.log(JSON.stringify(out, null, 1));
  throw new Error('stop');
}
try {
  const me = await base44.auth.me();
  out.steps.push({ me: { email: me.email, role: me.role } });
} catch (e: any) {
  out.steps.push({ me_error: String(e?.message || e).slice(0, 120) });
}
try {
  const res = await base44.functions.invoke('verifySession', { action: 'bootstrap' });
  const data = res?.data ?? res;
  out.steps.push({
    bootstrap: data?.valid === true ? 'VALID' : 'INVALID',
    bootstrapped: data?.bootstrapped === true,
    user: data?.user ? { email: data.user.email, role: data.user.role, company: data.user.company_name || null, unassigned: data.user.company_unassigned } : null,
    error: data?.error || null,
    token_minted: Boolean(data?.token),
  });
} catch (e: any) {
  out.steps.push({ bootstrap_error: String(e?.response?.data?.error || e?.message || e).slice(0, 250) });
}
console.log(JSON.stringify(out, null, 1));
