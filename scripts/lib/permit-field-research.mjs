import { crawlSite, EMAIL_RE, PHONE_RE, sameSite } from './office-research.mjs';
import { proofTargetFor, ROLE_PHRASES } from './proof-target.mjs';
import { sourceCache } from './permit-source-cache.mjs';
import { analyzeReadiness } from './permit-readiness.mjs';

const patterns = {
  phone: PHONE_RE, email: EMAIL_RE, address: /\b\d{1,6} [A-Za-z .]{2,60} (?:Street|St|Ave|Avenue|Rd|Road|Drive|Dr|Lane|Blvd|Way|Pike)\b/i,
  application: /\b(?:application|apply online|permit form)\b/i, fees: /\b(?:fees?|schedule of fees)\b/i,
  submission: /\b(?:submit|send|file|apply)\b.{0,70}\b(?:person|online|mail|email|portal|fax)\b/i,
  review_time: /\b(?:review|processing|approval)\b.{0,60}\d+.{0,20}(?:days|weeks)/i,
  authority: /\b(?:issues?|administers?|enforces?|reviews?|inspects?)\b/i,
  issuer: /\b(?:issues?|issued by|issuing)\b/i,
  office: /(?:department|office|inspector|administrator|clerk)\b/i,
};

// Unconfirmed findings stay separate from both the office and verified evidence.
export function findFieldLeads(job, crawl) {
  const { row, missing } = job;
  const leads = {};
  const terms = ROLE_PHRASES[row.role] || [];
  const matches = (s) => (row.office && s.includes(row.office.toLowerCase())) || terms.some((t) => s.includes(t));
  const host = new URL(crawl.site).host;
  for (const p of crawl.pages) {
    if (!sameSite(p.url, host)) continue;
    for (const raw of p.text.split('\n')) {
      const line = raw.trim().slice(0, 600);
      if (!line || !matches(line.toLowerCase())) continue;
      for (const field of missing) {
        if (leads[field] || !patterns[field]) continue;
        const value = line.match(patterns[field])?.[0];
        if (!value) continue;
        leads[field] = { value: ['phone', 'email', 'address'].includes(field) ? value : line, url: p.url, excerpt: line };
      }
      if (missing.includes('website') && !leads.website) leads.website = { value: p.url, url: p.url, excerpt: line };
    }
  }
  for (const link of [...(crawl.forms || []), ...(crawl.pdf || [])]) {
    if (!link.url || !sameSite(link.url, host)) continue;
    const title = `${link.text || ''} ${link.url}`.replace(/[-_]/g, ' ').toLowerCase();
    if (!matches(title)) continue;
    for (const f of ['fees', 'application']) {
      if (missing.includes(f) && patterns[f].test(title)) leads[f] = { value: link.url, url: link.url, excerpt: title };
    }
  }
  return leads;
}

export async function researchFields(job, crawl = crawlSite) {
  const stats = { requests: 0, reused: 0, bytes: 0 };
  let result;
  for (const site of new Set([job.row.permit_site, job.row.jurisdiction_site].filter(Boolean))) {
    result = await scanSite(job, crawl, site);
    if (!result) continue;
    for (const k of Object.keys(stats)) stats[k] += result.stats?.[k] || 0;
    if (!result.broken) return { ...result, stats };
  }
  return { result: stats.requests || result?.broken ? 'Site unavailable or identity mismatch' : 'Manual follow-up: no jurisdiction site',
    broken: Boolean(stats.requests || result?.broken), leads: {}, stats };
}

async function scanSite(job, crawl, site) {
  const { row, missing } = job;
  if (!URL.canParse(site)) return null;
  const u = new URL(site);
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password
    || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|localhost|internal|lan)$/i.test(u.hostname)) return null;
  const target = missing.length ? missing : ['authority'];
  const proofTarget = proofTargetFor({ missing_roles: [row.role], finding: {
    missing_proof: `${row.office || row.jurisdiction} ${target.join(' ')} ${target.includes('fees') ? 'fee schedule' : ''} ${target.includes('application') ? 'application form' : ''}`,
  } });
  const terms = target.map((f) => ({ phone: 'contact', email: 'directory', address: 'contact', website: 'department',
    fees: 'fee', submission: 'apply', issuer: 'permit', authority: 'permit' })[f] || f).filter((v) => /^[a-z_]+$/.test(v));
  // Sign/zoning rows: ordinance and regulation pages are evidence too — the
  // whole point of phase 13 is mining dimensional rules out of them.
  if (['sign_permit', 'zoning'].includes(row.role)) terms.push('sign', 'regulation', 'ordinance', 'resolution');
  // Never request a model-supplied URL. Prefer it only if the jurisdiction
  // links that same path during a fresh crawl of its own site.
  if (row.historical_url && sameSite(row.historical_url, new URL(site).host)) {
    const path = new URL(row.historical_url).pathname;
    if (path.length > 1) terms.push(path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  }
  const cache = crawl === crawlSite ? sourceCache(site) : null;
  const result = await crawl(site, { maxPages: 5, proofTarget, roleKey: new RegExp(terms.join('|'), 'i'),
    load: cache?.load, collectLinks: true,
    identity: { name: row.jurisdiction, state: row.state, county: row.county } });
  if (!result || !sameSite(result.site, new URL(site).host)) return { result: 'Site unavailable or identity mismatch', broken: true, leads: {}, stats: cache?.stats };
  const leads = findFieldLeads({ ...job, missing: target }, result);
  const { documents, extra } = cache ? await cache.collect(row, result.pages) : { documents: [], extra: [] };
  const readiness = analyzeReadiness(row, [...result.pages, ...extra], documents);
  return { result: `${result.pages.length} pages checked; ${Object.keys(leads).length} field leads`, leads, readiness, stats: cache?.stats };
}
