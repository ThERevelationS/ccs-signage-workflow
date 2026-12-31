declare const base44: any;
const out: any = {};
try {
  const r = await base44.auth.inviteUser('fred56@gmail.com', 'staff');
  out.result = 'accepted';
  out.response = JSON.stringify(r)?.slice(0, 300);
} catch (e: any) {
  out.result = 'rejected';
  out.status = e?.status ?? e?.response?.status;
  out.error = String(e?.message || e?.response?.data?.error || e).slice(0, 400);
  out.body = JSON.stringify(e?.response?.data)?.slice(0, 400);
}
console.log(JSON.stringify(out, null, 1));
