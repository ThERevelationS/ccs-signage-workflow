declare const base44: any;
const out: any = {};
for (const name of ['Notification', 'TimeClockAudit', 'TimeClockBreak', 'TimeClockBadge']) {
  try {
    const rows = await base44.entities[name].filter({}, null, 1);
    const items = Array.isArray(rows) ? rows : (rows?.items ?? []);
    out[name] = items.length > 0 ? 'has rows' : 'empty';
  } catch (e: any) { out[name] = 'err'; }
}
console.log(JSON.stringify(out));
