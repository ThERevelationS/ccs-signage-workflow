// Direct record-state probe: what does the FoundationProject record actually
// carry server-side? Settles whether the sign-money verification save persisted.
// Uses the browser's authenticated session to read through staffDataRead.
const fs = require('node:fs');
const lib = require('./lib.cjs');
const out = {};
(async () => {
  const { browser, page } = await lib.open({ allowAI: false });
  try {
    // use the page's own session to call staffDataRead for FoundationProject rows
    const result = await page.evaluate(async () => {
      const token = localStorage.getItem('sss_session_token');
      const res = await fetch('/api/functions/staffDataRead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sss-session': token },
        body: JSON.stringify({ entity: 'FoundationProject', limit: 50 }),
      });
      const text = await res.text();
      return { status: res.status, text: text.slice(0, 4000) };
    });
    out.direct = result;
    // parse rows if possible
    try {
      const body = JSON.parse(result.text);
      const rows = body.rows || body.data || body;
      if (Array.isArray(rows)) {
        out.projects = rows.map(r => ({
          id: r.id,
          items: Array.isArray(r.items) ? r.items.length : null,
          poles: Array.isArray(r.poles) ? r.poles.length : null,
          poleSigns: Array.isArray(r.poles) ? r.poles.reduce((n, p) => n + ((p.signs || []).length), 0) : null,
          totalKeys: Object.keys(r).filter(k => /^total_/.test(k)),
          signCost: r.total_sign_cost,
          supportCost: r.total_support_cost,
          grandTotal: r.grand_total,
          updated: r.updated_date,
        }));
      }
    } catch (e) { out.parseError = e.message; }
  } catch (e) {
    out.fatal = e.message.slice(0, 300);
  }
  fs.writeFileSync('.audit-work/live-x5-full/lvrecprobe-out.json', JSON.stringify(out, null, 2));
  await browser.close();
})();
