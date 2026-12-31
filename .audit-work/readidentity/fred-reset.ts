declare const base44: any;
try {
  await base44.auth.resetPasswordRequest('fred56@gmail.com');
  console.log(JSON.stringify({ reset_email_sent: true, at: new Date().toISOString() }));
} catch (e: any) {
  console.log(JSON.stringify({ reset_email_sent: false, error: String(e?.response?.data?.error || e?.message || e).slice(0, 200) }));
}
