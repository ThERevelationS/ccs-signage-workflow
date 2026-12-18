// v6 — X7 bagged-concrete approval through the live function API (zero AI).
// Default mode verifies the whole new server validation READ-ONLY via
// preview_approval, then withdraws the synthetic request — no catalog writes.
// `--approve` completes the real approval and verifies the created row
// server-side (leaves the ZZ row for manual cleanup in Master Inventory).
// Run from the repo root: node .audit-work/live-x5-full/post-quota/v6-x7-bagged.cjs [--approve]
const fs = require('node:fs'), path = require('node:path');

const APP = '68dfcc5e57bbbc35387da97c';
const token = fs.readFileSync('.audit-work/session-token.txt', 'utf8').trim();
const EST = '6b1915b53b1155b450cda9d0';
const APPROVE = process.argv.includes('--approve');
const out = { mode: APPROVE ? 'approve' : 'preview-only' };

async function inv(fn, payload = {}) {
  const r = await fetch(`https://ccshub.app/api/apps/${APP}/functions/${fn}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ session_token: token, ...payload }),
  });
  const d = await r.json().catch(() => ({}));
  if (r.status >= 400) {
    const err = new Error(`${fn} ${r.status}: ${d.error || d.message || JSON.stringify(d).slice(0, 200)}`);
    err.status = r.status; throw err;
  }
  if (d && d.ok === false) { const err = new Error(`${fn}: ${d.error || 'rejected'}`); err.status = 400; throw err; }
  return d;
}

(async () => {
  // 1. Locate the ZZ Concrete part if it still exists; else standalone submit.
  const parts = await inv('staffDataRead', { entity: 'BuilderPart', op: 'filter', query: { part_name: 'Concrete' }, limit: 10 });
  const partRows = parts.items || parts || [];
  const zz = Array.isArray(partRows) ? partRows.find((p) => /concrete/i.test(p.part_name || '') && p.unit === 'bag') : null;
  out.partFound = zz ? zz.id : null;

  const submission = { action: 'submit', request_id: 'zzbaggedx7' + Date.now().toString(36) };
  if (zz) Object.assign(submission, { source_builder_part_id: zz.id, estimate_id: zz.estimate_id || EST });
  else submission.proposed = {
    name: 'ZZ QA bagged concrete 80lb', target_source_key: 'concrete_stone',
    unit_type: 'bag', cost_per_unit: 6.25, description: 'ZZ synthetic verification request — withdraw after test',
  };
  const submitted = await inv('inventoryPartRequestAction', submission);
  const request = submitted.request || submitted;
  out.requestId = request.id;
  out.partLinked = !!request.source_builder_part_id;
  if (!out.requestId) { out.fail = 'submission returned no request id'; return finish(out); }

  // 2. Review: type offered, inputs type-restricted, bag→per_piece derived.
  const review = await inv('inventoryPartRequestAction', { action: 'review', id: out.requestId });
  const opts = review.options?.concrete_stone || {};
  out.reviewUnitMode = review.unit_mode;
  out.baggedTypeOffered = (opts.types || []).includes('bagged_concrete');
  out.brickInputsRestricted = (opts.inputs || []).every((i) => Array.isArray(i[4]) && i[4].includes('brick_stone'));
  if (!out.baggedTypeOffered) { out.fail = 'bagged_concrete not offered in review options — server validation not live'; return finish(out); }

  // 3. Preview approval as bagged — exercises catalogFields end-to-end, read-only.
  const proposed = { ...(review.request?.proposed || {}), material_type: 'bagged_concrete', unit_type: 'per_piece', cost_per_unit: 6.25 };
  let preview;
  try {
    preview = await inv('inventoryPartRequestAction', { action: 'preview_approval', id: out.requestId, proposed });
  } catch (e) {
    out.fail = 'bagged preview_approval rejected: ' + e.message;
    return finish(out);
  }
  const catalog = preview.catalog || {};
  out.preview = {
    material_type: catalog.material_type, unit: catalog.unit, cost_per_unit: catalog.cost_per_unit,
    show_in_foundation: catalog.show_in_foundation,
    brickKeysPresent: Object.keys(catalog).filter((k) => k.startsWith('brick_')),
    entity_ok: !!catalog.material_name,
  };
  const previewOk = catalog.unit === 'bag' && catalog.show_in_foundation === true
    && catalog.material_type === 'bagged_concrete' && out.preview.brickKeysPresent.length === 0;
  out.previewOk = previewOk;

  // 4. Negatives: brick without dims must 400; unsupported rebar must 400.
  for (const [label, prop, extra] of [
    ['brick-no-dims', { ...proposed, material_type: 'brick_stone' }, {}],
    ['rebar-unsupported', { ...proposed, material_type: 'rebar' }, {}],
  ]) {
    try {
      await inv('inventoryPartRequestAction', { action: 'preview_approval', id: out.requestId, proposed: prop, ...extra });
      out[label] = 'NOT-REJECTED';
    } catch (e) { out[label] = e.status === 400 ? 'rejected-400' : 'rejected-' + (e.status || 'err'); }
  }

  // 5. Optional real approval.
  if (APPROVE) {
    const approved = await inv('inventoryPartRequestAction', { action: 'approve', id: out.requestId, proposed });
    out.createdInventoryId = approved.request?.created_inventory_id;
    if (out.createdInventoryId) {
      const row = await inv('staffDataRead', { entity: 'FoundationInventory', op: 'get', id: out.createdInventoryId, cursor: String(Date.now()) });
      const item = row.item || row;
      out.createdRow = {
        unit: item.unit, show_in_foundation: item.show_in_foundation, material_type: item.material_type,
        brickKeysPresent: Object.keys(item).filter((k) => k.startsWith('brick_') && item[k] != null),
      };
      out.approveOk = item.unit === 'bag' && item.show_in_foundation === true;
      out.cleanupNote = 'ZZ bagged row ' + out.createdInventoryId + ' left in FoundationInventory — delete manually in Master Inventory';
    } else out.approveOk = false;
  } else {
    const wd = await inv('inventoryPartRequestAction', { action: 'withdraw', id: out.requestId });
    out.withdrawn = (wd.request || wd).status === 'withdrawn';
  }

  out.pass = out.baggedTypeOffered && out.brickInputsRestricted && previewOk
    && out['brick-no-dims'] === 'rejected-400' && out['rebar-unsupported'] === 'rejected-400'
    && (APPROVE ? out.approveOk === true : out.withdrawn === true);
  finish(out);
})().catch((e) => { out.error = e.message; finish(out); process.exitCode = 1; });

function finish(out) {
  fs.writeFileSync(path.join(__dirname, 'pq-v6.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({
    pass: !!out.pass, fail: out.fail, mode: out.mode,
    baggedTypeOffered: out.baggedTypeOffered, brickInputsRestricted: out.brickInputsRestricted,
    previewOk: out.previewOk, brickNeg: out['brick-no-dims'], rebarNeg: out['rebar-unsupported'],
    withdrawn: out.withdrawn, approveOk: out.approveOk,
  }));
  if (!out.pass) process.exitCode = 1;
}
