// One-shot fred56 completion — run once the OTP is in the local creds json.
// verifyOtp -> login -> confirm identity+role -> write resulting state back.
declare const base44: any;
import fs from 'node:fs';

const path = 'C:/Users/BrettHeinlein/.ccs-test-user.json';
const creds = JSON.parse(fs.readFileSync(path, 'utf8'));
const out: any = { steps: [] };

if (!creds.otp) {
  console.log(JSON.stringify({ error: 'no otp field in creds json yet' }));
} else {
  // 1. verify
  try {
    await base44.auth.verifyOtp({ email: creds.email, otpCode: String(creds.otp).trim() });
    out.steps.push({ verifyOtp: 'accepted' });
  } catch (e: any) {
    out.steps.push({ verifyOtp: 'rejected', error: String(e?.response?.data?.error || e?.message || e).slice(0, 200) });
  }

  // 2. login
  try {
    await base44.auth.loginViaEmailPassword(creds.email, creds.base44_password);
    out.steps.push({ login: 'SUCCESS' });
  } catch (e: any) {
    out.steps.push({ login: 'FAILED', error: String(e?.response?.data?.error || e?.message || e).slice(0, 200) });
  }

  // 3. identity confirm
  try {
    const me = await base44.auth.me();
    out.steps.push({ me: { id: me.id, email: me.email, role: me.role } });
    out.role = me.role;
  } catch (e: any) {
    out.steps.push({ me_error: String(e?.message || e).slice(0, 150) });
  }

  // scrub the otp from the json once consumed
  if (out.steps.some((s: any) => s.verifyOtp === 'accepted')) {
    delete creds.otp;
    creds.verified_at = new Date().toISOString();
    fs.writeFileSync(path, JSON.stringify(creds, null, 1));
    out.steps.push({ otp_scrubbed: true });
  }
  console.log(JSON.stringify(out, null, 1));
}
