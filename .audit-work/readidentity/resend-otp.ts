declare const base44: any;
try {
  await base44.auth.resendOtp('fred56@gmail.com');
  console.log(JSON.stringify({ resent: true, at: new Date().toISOString() }));
} catch (e: any) {
  console.log(JSON.stringify({ resent: false, error: String(e?.response?.data?.error || e?.message || e).slice(0, 200) }));
}
