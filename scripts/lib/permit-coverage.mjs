import { fingerprint } from './permit-evidence-history.mjs';

const DAY = 86400000;
const time = (value) => Date.parse(value || '') || 0;
const fields = ['office', 'phone', 'email', 'address', 'website', 'application', 'fees', 'submission', 'review_time'];
// Scores rank evidence, not statistical probabilities. Contact completeness
// must not elevate a referral into an issuing authority.
const confidence = { verified: 95, enforcement: 70, role_lead: 45, office_contact: 25,
  office_name: 15, jurisdiction_contact: 10, jurisdiction_only: 0, recovered_lead: 10, archived_review: 0 };
const roleName = (s) => String(s || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const key = (...parts) => JSON.stringify(parts);

// The rolling mirror drops older lines. Keep only permit facts, never private
// attachments, job descriptions or customer details. Corrections replace by id.
export function learnPermits(lines, history, now = Date.now()) {
  for (const line of lines) {
    if (!line.id) continue;
    const id = fingerprint(line.id);
    const decided = time(line.permit_received_date) || time(line.approval_date);
    const submitted = time(line.submitted_date) || time(line.applied_date);
    if (line.is_sample || !line.locality_id || !decided || decided > now || time(line.denial_date) >= decided
      || (submitted && submitted > decided)) {
      delete history[id];
      continue;
    }
    const primary = roleName(line.office_type);
    const types = [...new Set((Array.isArray(line.office_types) ? line.office_types : []).map(roleName).filter(Boolean))];
    // A multi-purpose office's full capability list isn't proof that CCS
    // received every one of its permit types.
    const roles = primary && primary !== 'permitting' ? [primary] : types.length === 1 ? types : [];
    history[id] = {
      loc: line.locality_id, office: line.locality_office_id, roles, decided, project_type: line.row_name || line.office_type || '',
      job: line.work_order_id ? fingerprint(line.work_order_id) : null,
      days: submitted ? Math.round((decided - submitted) / DAY) : null,
      paid: line.jurisdiction_fee_status === 'paid' && Number.isFinite(line.jurisdiction_fee_amount)
        && line.jurisdiction_fee_amount >= 0 ? line.jurisdiction_fee_amount : null,
      method: line.submission_method || '', inspection: Boolean(time(line.inspection_date)),
      correction: line.correction_required === true, inspector: line.inspector_contact || '',
      steps: (Array.isArray(line.steps) ? line.steps : []).filter((s) => s?.checked && s.name).map((s) => String(s.name).slice(0, 120)).slice(0, 25),
    };
  }
}

export function buildCoverage(rows, lines, state, now = Date.now()) {
  const { history, checks } = state;
  learnPermits(lines, history, now);
  const prior = new Map(), active = new Map(), jurisdictions = new Map(), jobAreas = new Map();
  for (const p of Object.values(history).sort((a, b) => b.decided - a.decided)) {
    if (p.job) {
      if (!jobAreas.has(p.job)) jobAreas.set(p.job, new Set());
      jobAreas.get(p.job).add(p.loc);
    }
    if (!p.office) continue;
    for (const role of p.roles) {
      const k = key(p.loc, p.office, role);
      if (!prior.has(k)) prior.set(k, []);
      prior.get(k).push(p);
    }
  }
  for (const l of lines) {
    if (!l.id || l.is_sample || l.status === 'completed' || l.denial_date || history[fingerprint(l.id)]) continue;
    const k = key(l.locality_id, l.locality_office_id || '');
    active.set(k, Math.max(active.get(k) || 0, time(l.created_date), time(l.submitted_date)));
  }
  const due = [], totals = { confirmed: 0, probable: 0, direct: 0, fallback: 0, unreachable: 0 };
  for (const r of rows) {
    const archived = ['archived_review', 'recovered_lead'].includes(r.layer);
    const records = archived ? [] : prior.get(key(r.locality_id, r.office_id, r.role)) || [];
    const last = records[0];
    const recent = last && now - last.decided < 365 * DAY;
    const project = Math.max(active.get(key(r.locality_id, r.office_id)) || 0, active.get(key(r.locality_id, '')) || 0);
    const id = fingerprint([r.locality_id, r.office_id, r.office, r.role, archived]);
    const check = checks[id] || {};
    const missing = fields.filter((f) => !String(r[f] || '').trim());
    if (!['verified', 'enforcement'].includes(r.layer)) missing.push('authority');
    if (r.layer === 'enforcement') missing.push('issuer');
    const days = recent ? 365 : r.layer === 'verified' ? 180 : ['enforcement', 'role_lead'].includes(r.layer) ? 90
      : ['office_contact', 'jurisdiction_contact'].includes(r.layer) ? 60 : 30;
    const base = Math.max(check.at || 0, time(r.verified_at), last?.decided || 0);
    const signal = fingerprint([r.research_url, r.research_quote, r.website, r.application, r.fees, r.submission, r.phone, r.email, r.address,
      r.jurisdiction_site, r.permit_site, r.broken_contact, r.layer, r.historical_url]);
    const changed = check.signal && check.signal !== signal;
    const broken = check.broken || r.broken_contact;
    const needsScan = check.readiness_version !== 2 && r.role && (r.permit_site || r.jurisdiction_site) && (missing.includes('fees') || missing.includes('application'));
    const next = needsScan || changed || project > (check.at || 0) || time(r.evidence_at) > (check.at || 0) ? now
      : broken ? (check.at || 0) + DAY : base ? base + days * DAY : now;
    Object.assign(r, {
      coverage_id: id, completeness: Math.round(100 * fields.filter((f) => !missing.includes(f)).length / fields.length),
      authority_confidence: Math.max(confidence[r.layer] ?? 0, recent ? 80 : 0),
      missing: missing.join(', '), revisit_days: days, next_check: new Date(next).toISOString(),
      ccs_successes: records.length, ccs_last: last ? new Date(last.decided).toISOString().slice(0, 10) : '',
      ccs_paid: last?.paid ?? '', ccs_days: last?.days ?? '', ccs_method: last?.method || '',
      ccs_inspection: last?.inspection ?? '', ccs_corrections: last?.correction ?? '',
      ccs_steps: last?.steps.join('; ') || '', ccs_inspector: last?.inspector || '',
      ccs_project_type: last?.project_type || '', ccs_jurisdictions: jobAreas.get(last?.job)?.size ?? '',
      last_check: check.at ? new Date(check.at).toISOString() : '', check_result: check.result || '',
      field_leads: Object.entries(check.leads || {}).map(([field, v]) => `${field}: ${v.value} (${v.url})`).join(' | '),
      readiness: check.readiness, active_project: Boolean(project),
    });
    if (r.layer === 'archived_review') continue;
    if (!jurisdictions.has(r.locality_id)) jurisdictions.set(r.locality_id, new Set());
    const flags = jurisdictions.get(r.locality_id);
    if (!archived && r.layer === 'verified') flags.add('confirmed');
    if (!archived && (recent || ['role_lead', 'enforcement'].includes(r.layer))) flags.add('probable');
    if (!archived && (r.phone || r.email || r.website || r.address)) flags.add('direct');
    if (r.referral_phone || r.referral_email || r.referral_website || r.referral_address || r.jurisdiction_site) flags.add('fallback');
    if (next <= now) due.push({ row: r, signal, missing, priority: project ? 4 : broken ? 3 : changed ? 2 : archived || r.historical_url ? 1 : 0 });
  }
  for (const flags of jurisdictions.values()) {
    for (const flag of flags) totals[flag]++;
    if (!flags.has('direct') && !flags.has('fallback')) totals.unreachable++;
  }
  due.sort((a, b) => b.priority - a.priority || a.row.next_check.localeCompare(b.row.next_check));
  return { due, totals, jurisdictions: jurisdictions.size, successes: Object.keys(history).length };
}
