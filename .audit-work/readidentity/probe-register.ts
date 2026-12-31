declare const base44: any;
import fs from 'node:fs';
const creds = JSON.parse(fs.readFileSync('C:/Users/BrettHeinlein/.ccs-test-user.json', 'utf8'));
const out: any = {};
try {
  await base44.auth.register({ email: creds.email, password: creds.base44_password });
  out.result = 'accepted — OTP email sent';
} catch (e: any) {
  out.result = 'rejected';
  out.status = e?.status ?? e?.response?.status;
  out.error = String(e?.response?.data?.error || e?.response?.data?.message || e?.message || e).slice(0, 300);
}
console.log(JSON.stringify(out));
