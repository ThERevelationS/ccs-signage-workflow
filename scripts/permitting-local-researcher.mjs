#!/usr/bin/env node
// Local office researcher — ZERO spend replacement for refreshJurisdiction's
// LLM chain (InvokeLLM + UploadFile = the credit burn). Deterministic but deep:
//
//   queue row → official site (profile fields → past source URLs → domain
//   guesses → Wikidata) → SITEMAP crawl + keyword links + directory pages +
//   PDF-evidence detection → pattern extraction → county-site fallback for
//   townships → normalizeOfficeResearch → outbox enqueue
//
// Output is a needs_verification research draft in the SAME shape the LLM
// produced — the evidence-gated verifier still decides what gets promoted,
// so weak extractions stay needs_verification, never wrong-verified.
import { EVENTS_PATH } from './lib/events-path.mjs';
import { openSync, writeFileSync, readFileSync, appendFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { mirrorGet, mirrorFind, mirrorIter, mirrorApply } from './lib/entity-mirror.mjs';
import { enqueue, deepEqual, outboxDepth } from './lib/outbox.mjs';
import { normalizeOfficeResearch } from '../base44/shared/permittingOfficeResearch.mjs';
import { fetchText, extract, crawlSite, discoverSite, PHONE_RE, EMAIL_RE, PAGE_KEY, DIR_KEY, wikidataSite, domainGuesses, siteJurisdictionVerdict } from './lib/office-research.mjs';
import { pdfPages } from './lib/pdf-extract.mjs';
import { rosterContact } from './lib/office-research.mjs';
import { regionalProvidersFor } from '../base44/shared/regionalProviders.mjs';
import { waitWhilePaused, heartbeat } from './lib/server-control.mjs';
import { claim, releaseClaim, claimedIds, readCooldowns, readCooldown, writeCooldown, migrateSliceClaims, publishTargets, tiersDone, nextTierFor, tierExhausted, TIER_CD, GAP_TIERS, RESEARCH_GEN } from './lib/research-claims.mjs';
import { pendingBoosts, markBoostDone, boostTargets, spliceBoosts, boostDoneSet, divertHygieneBoosts, BOOST_FILE } from './lib/research-boost.mjs';
import { enqueueUnit } from './lib/devin-llm.mjs';
import { buildExtractUnit, EXTRACT_PROMPT_VERSION } from './lib/extract-unit.mjs';
import { quoteEvidences } from './lib/evidence-shape.mjs';
import { isOfficialSource } from './permitting-authority-verifier.mjs';
import { proofTargetFor } from './lib/proof-target.mjs';
import { newOutcomeId, appendResearchOutcome } from './lib/research-outcomes.mjs';
import { runResearchRedrivePass, readRedriveState, REDRIVE_PASS_MS } from './lib/research-redrive.mjs';
import { loadOfficeState } from './lib/verify-office-state.mjs';

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
// Dynamic work-claim model: workers are interchangeable `local-res-<id>`
// instances; claims+cooldowns are shared files, no fixed slicing.
const ID = Number(arg('--id', arg('--slice', 0)));
const WORKER = `local-res-${ID}`;
const EVENTS = EVENTS_PATH;
const SLEEP = Number(arg('--sleep', 1200));
// Backpressure while the write outbox is deep: research continues, but at a
// slower cadence until the capped flusher catches up. This prevents the local
// queue from becoming an unbounded second database during verification sweeps.
const backlogSleep = (ms) => {
  const d = outboxDepth();
  return d >= 2500 ? ms * 3 : d >= 1000 ? ms * 2 : ms;
};
const PAGE_SLEEP = Number(arg('--page-sleep', 300));
const MAX_PAGES = Number(arg('--max-pages', 9));
const ONCE = args.includes('--once');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const evFd = openSync(EVENTS, 'a');
const emit = (e) => { try { writeFileSync(evFd, JSON.stringify({ t: Date.now(), worker: WORKER, ...e }) + '\n', { flag: 'a' }); } catch {} };

const claimKey = (r) => r.id || `${r.jurisdiction_name}|${r.state}`;
const normalizeJurisdictionName = (name) => String(name || '').toLowerCase().replace(/\s+(city|village|township|county)$/i, '').trim();
const profileMirrorName = (state) => {
  const code = String(state || '').toLowerCase();
  return code === 'oh' || code === 'ky' ? `profiles-${code}.slim` : null;
};

export function createProfileReader({ get = mirrorGet, find = mirrorFind, iter = mirrorIter } = {}) {
  const iterate = function* (state) {
    const tables = state ? [profileMirrorName(state)].filter(Boolean) : ['profiles-oh.slim', 'profiles-ky.slim'];
    for (const table of tables) yield* iter(table, state ? { state: String(state).toUpperCase() } : {});
  };
  return {
    getById(id, state) {
      const preferred = profileMirrorName(state);
      const tables = preferred ? [preferred, preferred === 'profiles-oh.slim' ? 'profiles-ky.slim' : 'profiles-oh.slim'] : ['profiles-oh.slim', 'profiles-ky.slim'];
      for (const table of tables) {
        const profile = get(table, id);
        if (profile) return profile;
      }
      return null;
    },
    findCounty(county, state) {
      const name = String(county || '').toLowerCase();
      for (const profile of iterate(state)) {
        if (/county/i.test(String(profile.type || '')) && String(profile.name || '').toLowerCase().includes(name) && String(profile.state || '').toUpperCase() === String(state || '').toUpperCase()) return profile;
      }
      return null;
    },
    findByJurisdiction(name, state) {
      const base = normalizeJurisdictionName(name);
      const table = profileMirrorName(state);
      if (!table) {
        for (const profile of iterate()) if (normalizeJurisdictionName(profile.name) === base && String(profile.state || '').toUpperCase() === String(state || '').toUpperCase()) return profile;
        return null;
      }
      const names = [base, ...['city', 'village', 'township', 'county'].map((suffix) => `${base} ${suffix}`)];
      return find(table, { state: String(state || '').toUpperCase(), nm: names })
        .find((profile) => normalizeJurisdictionName(profile.name) === base && String(profile.state || '').toUpperCase() === String(state || '').toUpperCase()) || null;
    },
    findEquivalent(profile, row, base) {
      const wanted = base(row.jurisdiction_name);
      const matches = [];
      for (const candidate of iterate(row.state)) {
        if (candidate.id !== profile.id && base(candidate.name) === wanted && String(candidate.state || '').toUpperCase() === String(row.state || '').toUpperCase()) matches.push(candidate);
      }
      return matches;
    },
    [Symbol.iterator]() { return iterate(); },
  };
}

function getProfileById(profiles, id, state) {
  return Array.isArray(profiles) ? profiles.find((profile) => profile.id === id) || null : profiles.getById(id, state);
}
function findCountyProfile(profiles, county, state) {
  const name = String(county || '').toLowerCase();
  const predicate = (profile) => /county/i.test(String(profile.type || '')) && String(profile.name || '').toLowerCase().includes(name) && String(profile.state || '').toUpperCase() === String(state || '').toUpperCase();
  return Array.isArray(profiles) ? profiles.find(predicate) || null : profiles.findCounty(county, state);
}
function queueCandidate(row, cooldowns, now) {
  const noSiteCooldown = 12 * 60 * 60 * 1000;
  if (!['not_started', 'partial_gaps'].includes(String(row.status || ''))) return false;
  const cooldown = cooldowns[claimKey(row)];
  return !cooldown || (cooldown.result === 'no_site' && now - new Date(cooldown.at).getTime() > noSiteCooldown);
}
export function* selectQueueCandidates(rows, cooldowns, now = Date.now(), alreadySorted = false) {
  if (alreadySorted) {
    for (const row of rows) if (queueCandidate(row, cooldowns, now)) yield row;
    return;
  }
  const pending = [];
  for (const row of rows) if (queueCandidate(row, cooldowns, now)) pending.push(row);
  pending.sort((a, b) => Number(b.demand_weight || 0) - Number(a.demand_weight || 0));
  yield* pending;
}
export function countQueueCandidates(rows, cooldowns, claimed = new Set(), now = Date.now()) {
  let count = 0;
  for (const row of rows) if (queueCandidate(row, cooldowns, now) && !claimed.has(claimKey(row))) count++;
  return count;
}

export function profileResearchWrite(profile, row, research, note) {
  if (!profile?.id || deepEqual(researchComparable(research), researchComparable(profile.office_research || {}))) return null;
  return {
    entity: 'JurisdictionProfile',
    op: 'update',
    id: profile.id,
    data: { office_research: research },
    mirror: `profiles-${String(profile.state || row.state).toLowerCase()}`,
    note,
  };
}

export function queueResearchCloseWrite(row, covered, countyFallback, label) {
  return {
    entity: 'SourceCollectionQueue',
    op: 'update',
    id: row.id,
    data: {
      status: covered >= 3 ? 'sources_found' : 'partial_gaps',
      missing_next: covered >= 3 ? null : `local research — ${covered}/7 roles found; thin evidence${countyFallback ? ' (county-level)' : ''}`,
    },
    note: `research close — ${label}`,
  };
}

export function researchClaimKeys({ gapTargets = [], queueRows = [], fulfillTargets = [], claimed = new Set() } = {}) {
  return [
    ...gapTargets.map((target) => `gap-${target.locality_id}`).filter((key) => !claimed.has(key)),
    ...queueRows.map(claimKey).filter((key) => !claimed.has(key)),
    ...fulfillTargets.map((target) => `ff-${target.office.id}`).filter((key) => !claimed.has(key)),
  ];
}

// Research an office_research pool for one jurisdiction.
// opts.wanted — Set of role names the extraction should aim at (gap-target
// research passes the office's missing roles; queue research passes null).
// opts.queueClose === false skips the SourceCollectionQueue close-write —
// synthetic gap targets aren't queue rows.
// opts.merge === true unions new roles into the profile's existing
// office_research (gap research never drops evidence already there).
const roleKey = (r) => `${r?.role}|${String(r?.office_name || '').trim().toLowerCase()}|${String(r?.official_source_url || '').trim().toLowerCase()}|${String(r?.responsibility_quote || '').replace(/\s+/g, ' ').trim().toLowerCase()}`;
// office_research.researched_at changes on every crawl even when evidence is
// byte-for-byte identical. Compare with that clock stripped so retry tiers do
// not enqueue meaningless full-profile rewrites while the outbox is deep.
const researchComparable = (r) => (r && typeof r === 'object' ? { ...r, researched_at: null } : r);
function enqueueProfileResearch(targetProfile, row, research, note) {
  const write = profileResearchWrite(targetProfile, row, research, note);
  if (!write) return false;
  enqueue(write);
  mirrorApply(write.mirror, { id: targetProfile.id, office_research: research });
  targetProfile.office_research = research; // later tiers in this worker compare against what they just wrote
  return true;
}
async function research(row, profile, profiles, opts = {}) {
  const label = `${row.jurisdiction_name}, ${row.state}`;
  emit({ stage: 'office_res_step', address: label, start: true, detail: `local research — discovering official site${opts.wanted ? ` (aiming at ${[...opts.wanted].join(', ')})` : ''}` });
  const name = String(row.jurisdiction_name || '').replace(/\s+(city|village|township|county)$/i, '');
  const { site, countyFallback, roster } = await discoverSite({
    name,
    state: row.state,
    type: row.jurisdiction_type || profile?.type,
    county: row.parent_county_name || profile?.parent_county?.name,
    profile,
    profiles,
    findCountyProfile: (county, state) => findCountyProfile(profiles, county, state),
  });
  if (!site) {
    // MP-4.6/4.7 — the state roster still has this jurisdiction's clerk
    // phone/address. Crawl it before declaring no_site; whatever lands goes
    // on the profile even without an official site.
    if (roster && profile) {
      const rcrawl = await crawlSite(roster, { maxPages: 4, proofTarget: opts.proofTarget || null }).catch(() => null);
      const contact = rcrawl ? rosterContact(rcrawl.pages, row.jurisdiction_name) : null;
      if (contact) {
        const research = { ...(profile.office_research || {}), roster_contact: contact, roles: profile.office_research?.roles || [] };
        enqueue({ entity: 'JurisdictionProfile', op: 'update', id: profile.id, data: { office_research: research }, note: `roster contact — ${label}` });
        mirrorApply(profile.state === 'KY' ? 'profiles-ky' : 'profiles-oh', { id: profile.id, office_research: research });
        emit({ stage: 'office_res_step', address: label, step: true, detail: `no site — roster contact found via ${roster} (${[contact.phone, contact.email].filter(Boolean).join(', ') || 'address only'})` });
      }
    }
    // MP-4.2/4.5 — no site doesn't mean no provider: ADDs/RPCs administer
    // zoning for member jurisdictions. Record the covering body + taxonomy.
    if (profile) {
      const rps = regionalProvidersFor(row.parent_county_name, row.state);
      if (rps.length) {
        const research = { ...(profile.office_research || {}), regional_providers: rps, roles: profile.office_research?.roles || [] };
        enqueue({ entity: 'JurisdictionProfile', op: 'update', id: profile.id, data: { office_research: research, provider_type: 'regional' }, note: `regional provider — ${label}` });
        mirrorApply(profile.state === 'KY' ? 'profiles-ky' : 'profiles-oh', { id: profile.id, office_research: research, provider_type: 'regional' });
        emit({ stage: 'office_res_step', address: label, step: true, detail: `no site — regional provider ${rps[0].name} covers ${row.parent_county_name || 'county'}` });
      }
    }
    emit({ stage: 'office_res_review', address: label, ok: false, detail: 'no official site found (profile + guesses + wikidata + search + county + roster)' }); return { result: 'no_site', added: 0 };
  }

  emit({ stage: 'office_res_step', address: label, step: true, detail: `site: ${site}${countyFallback ? ' (county fallback)' : ''}` });
  // MP-1.4: high-demand or metro rows get deep crawls — department pages on
  // city sites hide behind /government indexes a link-layer deeper than the
  // 9-page default reaches.
  const deep = opts.deep ?? (Number(row.demand_weight || 0) >= 10 || /city/i.test(String(row.jurisdiction_type || '')));
  const identity = countyFallback
    ? { name: row.parent_county_name, county: row.parent_county_name, state: row.state, type: 'county' }
    : {
      name: row.jurisdiction_name, type: row.jurisdiction_type || profile?.type, state: row.state, county: row.parent_county_name || profile?.parent_county?.name,
      manual: site === profile?._manual_website_url || site === profile?._manual_permitting_url,
    };
  const crawl = await crawlSite(site, { maxPages: opts.maxPages || (deep ? 15 : 9), deep, proofTarget: opts.proofTarget || null, identity });
  if (!crawl) { emit({ stage: 'office_res_review', address: label, ok: false, detail: `site unreachable: ${site}` }); return { result: 'no_site', added: 0 }; }
  const crawledPages = [...(crawl.pages || [])];
  emit({ stage: 'office_res_step', address: label, step: true, detail: `crawled ${crawl.crawled} page(s) · ${crawl.pdf.length} permit PDF(s)` });

  // MP-3.1 — PDF text joins extraction: permit PDFs carry office names, fees,
  // and form titles that filename matching alone can't see.
  const pdfPgs = await pdfPages(crawl.pdf);
  crawledPages.push(...pdfPgs);
  const isCountyRow = /county/i.test(String(row.jurisdiction_type || ''));
  const roles = extract([...crawl.pages, ...pdfPgs], opts.wanted || null, { countyScope: isCountyRow, jurisdiction: row.jurisdiction_name });
  if (countyFallback) for (const r of roles) { r.service_area = r.service_area || `${row.parent_county_name} — county-administered for ${row.jurisdiction_name}`; }

  emit({ stage: 'office_res_step', address: label, step: true, detail: `${roles.length} role(s) extracted (${pdfPgs.length} PDF texts read)` });
  // Zero roles on the local site → try the parent county before declaring
  // no_evidence. Small villages put zoning/electrical/ROW on the county site;
  // the wrong-place miss was the top error stream.
  if (!roles.length && !countyFallback && row.parent_county_name) {
    const cname = String(row.parent_county_name).replace(/\s+county$/i, '');
    const cprof = findCountyProfile(profiles, cname, row.state);
    const csite = cprof?.website_url || cprof?._manual_website_url || cprof?.permitting_url;
    if (csite && csite !== site) {
      const ccrawl = await crawlSite(csite, { proofTarget: opts.proofTarget || null, identity: { name: cname, county: cname, type: 'county', state: row.state } });
      if (ccrawl) {
        const countyPages = [...ccrawl.pages, ...await pdfPages(ccrawl.pdf)];
        crawledPages.push(...countyPages);
        roles.push(...extract(countyPages, opts.wanted || null, { countyScope: true, jurisdiction: row.parent_county_name }));
        for (const r of roles) r.service_area = r.service_area || `${row.parent_county_name} — county-administered for ${row.jurisdiction_name}`;
        if (roles.length) emit({ stage: 'office_res_step', address: label, step: true, detail: `local site empty → county site yielded ${roles.length} role(s)` });
      }
    }
  }
  if (!roles.length) { emit({ stage: 'office_res_review', address: label, ok: false, detail: `site found but no office evidence on ${crawl.crawled} page(s)` }); return { result: 'no_evidence', added: 0, pages: crawledPages }; }
  // MP-3.2 — application-form links attach to sign_permit (the filing the
  // user actually submits); first match wins, name from anchor text.
  const form = (crawl.forms || [])[0];
  if (form) {
    const sp = roles.find((r) => r.role === 'sign_permit') || roles[0];
    sp.research_fields = { ...(sp.research_fields || {}), application_form_url: form.url, application_form_name: (form.text || '').slice(0, 120) || 'application' };
  }

  // County-administered findings still belong on THIS profile — service_area
  // tags preserve provider identity and the verifier's county fallback reads
  // them. Writing them to `null` discarded the whole extraction (the old
  // countyFallback path produced zero research despite succeeding).
  const targetProfile = profile;
  const normalized = normalizeOfficeResearch({ roles }, { jurisdiction: { id: targetProfile?.id, name: row.jurisdiction_name, state: row.state, type: row.jurisdiction_type } });
  let out = normalized, added = normalized.roles.length, freshRoles = normalized.roles;
  if (opts.merge && targetProfile) {
    const prev = targetProfile.office_research?.roles || [];
    const seen = new Set(prev.map(roleKey));
    const fresh = normalized.roles.filter((r) => !seen.has(roleKey(r)));
    added = fresh.length;
    freshRoles = fresh;
    out = { ...(targetProfile.office_research || {}), ...normalized, roles: [...prev, ...fresh] };
  }
  // Roles that gained verifier-passing evidence this pass — the extract-feed
  // decision keys on these, not the raw add count: a junk nav-quote "add"
  // must never suppress the AI evidence hunt for the roles still unproven.
  const rolesGained = [...new Set(freshRoles.filter((r) => quoteEvidences(String(r?.responsibility_quote || ''))).map((r) => r.role))];
  enqueueProfileResearch(targetProfile, row, out, `local research — ${label}`);
  const covered = roles.length;
  if (opts.queueClose !== false) {
    enqueue(queueResearchCloseWrite(row, covered, countyFallback, label));
    mirrorApply('queue', { id: row.id, status: covered >= 3 ? 'sources_found' : 'partial_gaps' });
  }
  emit({ stage: 'office_res_done', address: label, ok: true, detail: `LOCAL research — ${covered}/7 roles${opts.merge ? ` (+${added} new)` : ''}${countyFallback ? ' (county-administered)' : ''} from ${site} → ${covered >= 3 ? 'sources_found' : 'partial_gaps'}` });
  return { result: 'researched', added, rolesGained, pages: crawledPages };
}

// ── Office fulfillment — when the research queue is dry, fill offices that
// have no reachable contact channel (1,463 of them measured). Crawls the
// jurisdiction's site for contact/directory blocks matching the office's
// name/type and fills EMPTY fields only — existing data is never touched.
const DEPT_KEY = [
  { re: /zoning/i, key: /zon/i },
  { re: /sign/i, key: /sign|permit|building|zoning/i },
  { re: /building/i, key: /build|code/i },
  { re: /electric/i, key: /electric/i },
  { re: /right|row|street|road|works|engineering/i, key: /works|street|road|engineering|utility/i },
  { re: /historic/i, key: /historic/i },
  { re: /planning/i, key: /plan/i },
];
const ADDR_RE = /\d{1,6}\s+[A-Z0-9][A-Za-z0-9. ]{3,60}(Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Highway|Hwy|Court|Ct|Place|Pl|Way|Pike|Route|Rte)\b/i;
const HOURS_RE = /((mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\s*[-–—&to\s]+(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?|daily|weekdays?)[^\n]{0,30}\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|am|pm)\s*[-–—]+\s*\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|am|pm)|hours?[^\n]{0,40}\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|am|pm)/i;

function extractContacts(pages, office) {
  const typeStr = `${office?.office_type || ''} ${(office?.office_types || []).join(' ')} ${office?.name || ''}`;
  const want = DEPT_KEY.filter((d) => d.re.test(typeStr)).map((d) => d.key);
  let best = null;
  for (const p of pages) {
    for (const line of p.text.split('\n')) {
      const ph = line.match(PHONE_RE)?.[0], em = line.match(EMAIL_RE)?.[0], ad = line.match(ADDR_RE)?.[0], hr = line.match(HOURS_RE)?.[0];
      if (!ph && !em && !ad && !hr) continue;
      const score = (want.length && want.some((w) => w.test(line)) ? 3 : /department|office|permit|zoning|building|works|clerk|contact|administrator|hours/i.test(line) ? 1 : 0)
        + (ph ? 1 : 0) + (em ? 1 : 0) + (ad ? 1 : 0) + (hr ? 0.5 : 0);
      if (!best || score > best.score) best = { score, phone: ph, email: em, address: ad, hours: hr, url: p.url };
    }
    // mailto: links — a department page's mailto IS the office's email even
    // when the visible text says "Email us". Attach to dept-matching pages.
    const pageKey = (want.length && (want.some((w) => w.test(p.url)) || want.some((w) => w.test(p.text)))) || /contact|directory|department/i.test(p.url);
    if (pageKey && p.mailto?.length && (!best || !best.email)) {
      best = best || { score: 1 };
      best.email = best.email || p.mailto[0];
    }
  }
  return best;
}

// Fulfill candidates for the whole fleet — claimable means not in cooldown
// and not currently claimed by another researcher.
export function scanFulfillCandidates(locs, cooldowns, now = Date.now(), limit = Infinity, claimed = new Set()) {
  const CD = { filled: 24 * 3600 * 1000, none: 12 * 3600 * 1000, no_site: 24 * 3600 * 1000 };
  const targets = [];
  let count = 0;
  let openCount = 0;
  for (const l of locs || []) {
    if (l?.duplicate_of) continue;
    for (const o of l.offices || []) {
      if (String(o.contact_phone || o.contact_email || o.contact_website || o.contact_address || '').trim()) continue;
      const c = cooldowns[`ff-${o.id}`];
      if (c && now - new Date(c.at).getTime() < (CD[c.result] || CD.none)) continue;
      count++;
      if (!claimed.has(`ff-${o.id}`)) openCount++;
      if (targets.length < limit) targets.push({ loc: l, office: o });
    }
  }
  return { count, openCount, targets };
}
export function fulfillCandidates(locs, cooldowns, now = Date.now()) {
  return scanFulfillCandidates(locs, cooldowns, now).targets;
}

async function fulfillPass(profiles, cooldowns, claimed) {
  const { count, targets } = scanFulfillCandidates(mirrorIter('localities'), cooldowns, Date.now(), 40);
  if (!count) return false;
  emit({ stage: 'office_fill_pass', detail: `${count} office(s) missing all contact channels — fulfilling` });
  let worked = 0;
  for (const t of targets) {
    const { loc, office } = t;
    const label = `${office.name || 'office'} — ${loc.name}, ${loc.state}`;
    const key = `ff-${office.id}`;
    if (claimed.has(key) || !claim(key, WORKER)) continue;
    worked++;
    try {
      const profile = getProfileById(profiles, loc.jurisdiction_profile_id, loc.state);
      const { site } = await discoverSite({
        name: String(loc.name || '').replace(/\s+(city|village|township|county)$/i, ''),
        state: loc.state,
        type: 'city',
        county: loc.parent_county_name,
        profile,
        profiles,
        findCountyProfile: (county, state) => findCountyProfile(profiles, county, state),
      });
      let result = 'none';
      // Source order: the jurisdiction's own site first, then the parent
      // county — a county-administered provider's contacts live THERE, and
      // "looking in the wrong place" was the actual miss mode.
      const sites = [];
      if (site) sites.push(site);
      const cname = String(loc.parent_county_name || profile?.county_name || '').replace(/\s+county$/i, '');
      if (cname) {
        const cprof = findCountyProfile(profiles, cname, loc.state);
        const csite = cprof?.website_url || cprof?.permitting_url;
        if (csite && !sites.includes(csite)) sites.push(csite);
      }
      if (!sites.length) result = 'no_site';
      else {
        let best = null, bestSite = null;
        for (const s of sites) {
          const crawl = await crawlSite(s, { maxPages: 6 });
          if (!crawl) continue;
          const b = extractContacts(crawl.pages, office);
          if (b && (!best || b.score > best.score)) { best = b; bestSite = s; }
          if (best && (best.phone || best.email) && (best.address || best.hours)) break; // full hit — no need for county
        }
        if (best && (best.phone || best.email || best.address)) {
          const fill = {};
          if (!office.contact_phone && best.phone) fill.contact_phone = best.phone;
          if (!office.contact_email && best.email) fill.contact_email = best.email;
          if (!office.contact_address && best.address) fill.contact_address = best.address;
          if (!office.contact_website && best.url) fill.contact_website = best.url;
          if (!office.hours && best.hours) fill.hours = best.hours.slice(0, 120);
          if (Object.keys(fill).length) {
            const merged = loc.offices.map((o) => (o.id === office.id ? { ...o, ...fill } : o));
            enqueue({ entity: 'PermitLocality', op: 'update', id: loc.id, data: { offices: merged }, mirror: 'localities', note: `office fulfill — ${label}` });
            mirrorApply('localities', { id: loc.id, offices: merged });
            emit({ stage: 'office_fill_done', address: label, ok: true, detail: `filled ${Object.keys(fill).join('+')}${bestSite && bestSite !== sites[0] ? ' (county site)' : ''}` });
            result = 'filled';
          }
        }
      }
      writeCooldown(`ff-${office.id}`, { result });
    } catch (e) { emit({ stage: 'office_fill_error', address: label, ok: false, detail: String(e?.message || e).slice(0, 140) }); }
    finally { releaseClaim(`ff-${office.id}`); }
    await sleep(backlogSleep(SLEEP));
  }
  return worked > 0;
}

// ── Verification gap targeting (§1E) — the verifier's office-state file
// records WHY each office stayed needs_verification; researchers chase
// those gaps directly instead of only draining the discovery queue.
//
// Escalating tiers per locality, recorded in the shared cooldown store:
//   T1 standard crawl → T2 deep crawl (full sitemap, ~40 pages, linked PDFs,
//   directories, /?s= search pages, municipal code host) → T3 county official
//   site + state/regional providers aimed at the missing roles → T4 alternate
//   official domains (past source URLs, Wikidata, domain guesses).
// TIER_CD (2h) sits between tiers; all four tried with no better evidence =
// exhausted → the verifier's needs_review ("a person needs to look").
const OFFICE_STATE = '.audit-work/verify-office-state.json';
const VERIFY_FIRST = '.audit-work/verify-first.jsonl';
export const REVIEW_ATTEMPTS = 20; // strikes before an office needs a person (AND all tiers tried)
// Every non-terminal gap reason is chaseable; non_permit_body is a correct
// rejection, never a research target.
export const RESEARCHABLE_REASONS = new Set(['no_research', 'no_quote', 'no_role_match', 'unofficial_source', 'wrong_jurisdiction_source', 'county_scope', 'other']);
const TIER_LABEL = { 1: 'Crawling', 2: 'Deep crawl of', 3: 'County & regional search for', 4: 'Trying alternate official sites for' };
// County-provider verification is the highest-value NORMAL target because one
// verified county office can cascade downstream — but the explicit audit boost
// lane still leads all normal work. Keep those two priority dimensions separate.
export function prioritizeCountyLane(open) {
  const boosts = (open || []).filter((t) => t.boost);
  // County boosts lead the lane itself — a verified county office cascades
  // to every township it covers, the highest-value research outcome there is.
  // Class ordering inside each half is preserved (stable sort upstream).
  const countyBoosts = boosts.filter((t) => t.county_provider);
  const otherBoosts = boosts.filter((t) => !t.county_provider);
  const normal = (open || []).filter((t) => !t.boost);
  const county = normal.filter((t) => t.county_provider);
  const rest = normal.filter((t) => !t.county_provider);
  return [...countyBoosts, ...otherBoosts, ...county, ...rest];
}
export const GAP_CD = { new: TIER_CD, none: TIER_CD }; // legacy name — uniform 2h between tiers

// Scan the office-state file into per-locality research targets. Returns
// { targets, cooling, nextRelease, exhausted }: `targets` are claimable now,
// `cooling` have unclaimed tiers but are inside TIER_CD (sorted least-recently-
// tried first — the no-idle fallback draws from them), `exhausted` have run
// all tiers (needs_review territory). Held offices re-enter at their next
// untried tier — existing attempts count as T1 done.
export function gapTargetScan(state, locs, cooldowns, now = Date.now()) {
  const locById = new Map((locs || []).map((loc) => [loc.id, loc]));
  return gapTargetScanWithLookup(state, (id) => locById.get(id), cooldowns, now);
}

export function gapTargetScanWithLookup(state, getLocality, cooldowns, now = Date.now()) {
  const byLoc = new Map();
  const localityCache = new Map();
  for (const [key, rec] of Object.entries(state?.offices || {})) {
    if (!rec || rec.status !== 'needs_verification') continue;
    const reasons = rec.reasons || [];
    if (reasons.includes('non_permit_body')) continue;
    if (!reasons.some((r) => RESEARCHABLE_REASONS.has(r))) continue;
    if (!localityCache.has(rec.locality_id)) {
      const loc = getLocality(rec.locality_id);
      const liveKeys = loc && !loc.duplicate_of ? new Set((loc.offices || []).map((office) => `${loc.id}:${office.id || office.name}`)) : null;
      localityCache.set(rec.locality_id, { loc, liveKeys });
    }
    const locality = localityCache.get(rec.locality_id);
    if (!locality.loc || !locality.liveKeys?.has(key)) continue;
    const t = byLoc.get(rec.locality_id) || { loc: locality.loc, count: 0, roles: new Set(), reasons: new Set(), attempts: 0, recycle_active: 0 };
    t.count++;
    for (const r of rec.missing_roles || []) t.roles.add(r);
    for (const r of reasons) if (RESEARCHABLE_REASONS.has(r)) t.reasons.add(r);
    t.attempts = Math.max(t.attempts, rec.attempts || 0);
    if (rec.recycle_active) t.recycle_active++;
    byLoc.set(rec.locality_id, t);
  }
  const targets = [], cooling = [], exhausted = [], exhaustedDetail = [];
  let nextRelease = null;
  for (const [locId, t] of byLoc) {
    const loc = t.loc;
    const cd = cooldowns[`gap-${locId}`];
    const tier = nextTierFor(cd, t.attempts > 0, RESEARCH_GEN);
    const detail = { locality_id: locId, loc, jurisdiction: loc?.name || null, state: loc?.state || null, gap_offices: t.count, missing_roles: [...t.roles], reasons: [...t.reasons], attempts: t.attempts, last_try: cd?.at || null, recycle_active: t.recycle_active };
    if (tier == null) { exhausted.push(locId); exhaustedDetail.push(detail); continue; }
    const release = cd?.at ? new Date(cd.at).getTime() + TIER_CD : 0;
    const target = { ...detail, tier };
    if (release > now) {
      target.release = release;
      cooling.push(target);
      if (nextRelease == null || release < nextRelease) nextRelease = release;
    } else targets.push(target);
  }
  for (const t of targets) t.county_provider = /county/i.test(t.loc?.name || '');
  // County providers first — a single verified county building/electrical
  // office can cascade-resolve dozens of township offices downstream, so
  // county verification is worth more than any other research target.
  targets.sort((a, b) => (b.county_provider - a.county_provider) || b.gap_offices - a.gap_offices || a.tier - b.tier);
  cooling.sort((a, b) => String(a.last_try || '').localeCompare(String(b.last_try || '')) || a.tier - b.tier);
  return { targets, cooling, nextRelease, exhausted, exhaustedDetail };
}
export function gapTargets(state, locs, cooldowns, now = Date.now()) {
  return gapTargetScan(state, locs, cooldowns, now).targets;
}
const readJSON = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const readControl = () => readJSON('.audit-work/server-control.json', {});

// Shared write tail for T3/T4 — normalize the extracted roles, union them
// into the profile's existing office_research (never drop evidence), enqueue.
function finishRoles(row, profile, roles, label, tag, pages = []) {
  if (!roles.length) { emit({ stage: 'office_res_review', address: label, ok: false, detail: `${tag} — no office evidence` }); return { result: 'no_evidence', added: 0, rolesGained: [], pages }; }
  const normalized = normalizeOfficeResearch({ roles }, { jurisdiction: { id: profile?.id, name: row.jurisdiction_name, state: row.state, type: row.jurisdiction_type } });
  const prev = profile.office_research?.roles || [];
  const seen = new Set(prev.map(roleKey));
  const fresh = normalized.roles.filter((r) => !seen.has(roleKey(r)));
  const rolesGained = [...new Set(fresh.filter((r) => quoteEvidences(String(r?.responsibility_quote || ''))).map((r) => r.role))];
  const out = { ...(profile.office_research || {}), ...normalized, roles: [...prev, ...fresh] };
  enqueueProfileResearch(profile, row, out, `local research — ${label}`);
  emit({ stage: 'office_res_done', address: label, ok: true, detail: `${tag} — +${fresh.length} new role evidence (${normalized.roles.length} extracted)` });
  return { result: 'researched', added: fresh.length, rolesGained, pages };
}

// County-scope coverage statement — the verifier's county_scope guard reads
// service_area / delegation_quote for these words; find the real sentence.
const SCOPE_OK = /unincorporated|township|outside.{0,30}(city|village|incorporat|municipal)|rural|county.?wide|all areas|entire county/i;
function scopeSentence(text) {
  for (const m of String(text || '').matchAll(/[^\n.]{10,240}(unincorporated|township|outside[^\n.]{0,30}(city|village|incorporat|municipal)|rural|county.?wide|entire county|all areas)[^\n.]{0,160}\.?/gi)) {
    const s = m[0].trim();
    if (s.length >= 40) return s.slice(0, 300);
  }
  return null;
}

export function providerQuoteNamesLocality(quote, row) {
  const type = row?.jurisdiction_type;
  if (!['city', 'township', 'village'].includes(type)) return false;
  const normalize = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const name = normalize(row.jurisdiction_name).replace(new RegExp(`^${type} of(?: |$)|(?:^| )${type}$`, 'g'), '').trim();
  const text = ` ${normalize(quote)} `;
  return Boolean(name && (text.includes(` ${type} of ${name} `) || text.includes(` ${name} ${type} `)));
}

// T3 — county official site + state/regional providers (regionalProvidersFor),
// extraction aimed at the missing roles; county_scope targets also hunt the
// coverage sentence on the county's own pages.
async function countyRegionalResearch(row, profile, profiles, wanted, t, proofTarget = null) {
  const label = `${row.jurisdiction_name}, ${row.state}`;
  if (!profile?.id) return { result: 'no_site', added: 0 };
  const county = String(row.parent_county_name || '').replace(/\s+county$/i, '');
  const cprof = county && findCountyProfile(profiles, county, row.state);
  const sites = [];
  const csite = cprof?.website_url || cprof?._manual_website_url || cprof?.permitting_url || cprof?._manual_permitting_url;
  if (csite) sites.push({ url: csite, kind: 'county' });
  for (const rp of regionalProvidersFor(row.parent_county_name, row.state)) {
    if (rp?.evidence_url) sites.push({ url: rp.evidence_url, kind: `regional ${rp.name}` });
  }
  if (!sites.length) { emit({ stage: 'office_res_review', address: label, ok: false, detail: 'T3 — no county site or regional provider to try' }); return { result: 'no_site', added: 0 }; }
  const scopeNeed = (t.reasons || []).includes('county_scope');
  const roles = [];
  const t3Pages = [];
  for (const s of sites.slice(0, 4)) {
    const identity = s.kind === 'county' ? { name: county, county, type: 'county', state: row.state } : null;
    const crawl = await crawlSite(s.url, { maxPages: s.kind === 'county' ? 15 : 8, deep: s.kind === 'county', proofTarget, identity }).catch(() => null);
    if (!crawl) continue;
    const pages = [...crawl.pages, ...await pdfPages(crawl.pdf)];
    t3Pages.push(...pages);
    const got = extract(pages, wanted, { countyScope: true, jurisdiction: row.jurisdiction_name });
    const scope = scopeNeed && scopeSentence(crawl.pages.map((p) => p.text).join('\n'));
    const before = roles.length;
    for (const r of got) {
      if (t.finding?.type === 'recheck_provider') {
        if (providerQuoteNamesLocality(r.responsibility_quote, row)) roles.push(r);
        continue;
      }
      r.service_area = r.service_area || `${row.parent_county_name} — county-administered for ${row.jurisdiction_name}`;
      if (scope) { r.delegation_quote = r.delegation_quote || scope; r.service_area = scope; }
      roles.push(r);
    }
    emit({ stage: 'office_res_step', address: label, step: true, detail: `T3 ${s.kind} ${s.url} → ${roles.length - before} role(s)${scope ? ' + coverage statement' : ''}` });
  }
  return finishRoles(row, profile, roles, label, 'T3', t3Pages);
}

// T4 — alternate official domains: source URLs already on identity-equal
// profiles, the Wikidata official website, .gov/.us domain variants not yet
// crawled. The known site's host is skipped — T1/T2 covered it.
async function altSiteResearch(row, profile, profiles, wanted, proofTarget = null) {
  const label = `${row.jurisdiction_name}, ${row.state}`;
  if (!profile?.id) return { result: 'no_site', added: 0 };
  const host = (u) => { try { return new URL(u).host.toLowerCase().replace(/^www\./, ''); } catch { return null; } };
  const base = (n) => String(n || '').toLowerCase().replace(/\s+(city|village|township|county|of)$/i, '').replace(/^(city|village|township)\s+(of\s+)?/i, '').trim();
  const eq0 = Array.isArray(profiles)
    ? profiles.filter((p) => p.id !== profile.id && base(p.name) === base(row.jurisdiction_name) && String(p.state || '').toUpperCase() === String(row.state || '').toUpperCase())
    : profiles.findEquivalent(profile, row, base);
  // Identity-equal means same ENTITY. Ohio/Kentucky reuse township names
  // across counties constantly, so name+state equality alone treats a rural
  // township and a distant same-named city as one entity — and sharing their
  // sites stamps the wrong municipality's evidence onto the profile (the
  // Mason Township (Lawrence) ← City of Mason (Warren) contamination). Same
  // name in a DIFFERENT county is never the same entity; unknown counties
  // cannot prove a difference and stay shareable.
  const countyOf = (x) => String(x?.parent_county_name || x?.parent_county?.name || '').toLowerCase().replace(/\s*county$/i, '').trim();
  const rowCounty = countyOf(row);
  const eq = (eq0 || []).filter((p) => { const pc = countyOf(p); return !pc || !rowCounty || pc === rowCounty; });
  const tried = new Set();
  for (const p of [profile, ...eq]) {
    for (const u of [p?.website_url, p?._manual_website_url, p?.permitting_url, p?._manual_permitting_url]) { const h = host(u); if (h) tried.add(h); }
  }
  const candidates = new Map();
  const add = (u) => { const h = host(u); if (h && !tried.has(h) && !candidates.has(h)) { try { const o = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`); candidates.set(h, `${o.protocol}//${o.host}`); } catch {} } };
  for (const p of [profile, ...eq]) for (const r of p?.office_research?.roles || []) add(r?.official_source_url);
  add(await wikidataSite(`${row.jurisdiction_name} ${row.jurisdiction_type === 'county' ? 'County' : ''}`.trim(), row.state === 'OH' ? 'Ohio' : 'Kentucky', row.parent_county_name).catch(() => null));
  for (const g of domainGuesses(row.jurisdiction_name, row.state, row.jurisdiction_type, row.parent_county_name)) add(g);
  const roles = [];
  for (const [h, u] of [...candidates].slice(0, 3)) {
    const identity = { name: row.jurisdiction_name, type: row.jurisdiction_type || profile.type, county: row.parent_county_name, state: row.state };
    const crawl = await crawlSite(u, { maxPages: 8, proofTarget, identity }).catch(() => null);
    if (!crawl) continue;
    // Content-level identity check on the crawled pages themselves — T4
    // candidates are the highest-risk adoption channel (guessed/shared
    // domains), so extraction never runs on a site that contradicts the
    // jurisdiction's identity.
    const crawlText = (crawl.pages || []).slice(0, 4).map((p) => p.text || '').join(' ').slice(0, 20000);
    if (siteJurisdictionVerdict(crawlText, identity) === 'mismatch') {
      emit({ stage: 'office_res_review', address: label, ok: false, detail: `T4 ${h} — rejected: site content contradicts ${row.jurisdiction_name} identity` });
      continue;
    }
    const got = extract([...crawl.pages, ...await pdfPages(crawl.pdf)], wanted, { countyScope: /county/i.test(String(row.jurisdiction_type || '')), jurisdiction: row.jurisdiction_name });
    roles.push(...got);
    emit({ stage: 'office_res_step', address: label, step: true, detail: `T4 ${h} → ${got.length} role(s)` });
  }
  if (!candidates.size) { emit({ stage: 'office_res_review', address: label, ok: false, detail: 'T4 — no alternate official domains left to try' }); return { result: 'no_site', added: 0 }; }
  return finishRoles(row, profile, roles, label, 'T4');
}

// ── SWE extraction feed ────────────────────────────────────────────────
// After a T1–T3 crawl that still can't quote or match an office, hand the
// fetched official-domain pages to the ai-extractor queue: the model hunts
// verbatim proof sentences the regex pass missed. One pending unit per
// locality; unchanged page sets aren't re-sent.
const AI_FEED_REASONS = new Set(['no_quote', 'no_role_match', 'no_research', 'wrong_jurisdiction_source', 'exists_unproven', 'provider_resolution', 'judge_unclear', 'needs_recheck', 'review_recycle', 'zoning_authority_proof']);
const SENT_DIR = '.audit-work/extract-sent';
const pageHash = (p) => { const s = `${p.url}|${(p.text || '').length}`; let h = 0; for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0; return h; };
function feedExtractUnit(t, pages, profile, state, outcome = null) {
  try {
    if (!pages?.length || t.tier > 3 || t.finding?.type === 'recheck_provider') return false;
    if (!(t.reasons || []).some((r) => AI_FEED_REASONS.has(r))) return false;
    const official = pages.filter((p) => isOfficialSource(p.url, profile));
    if (!official.length) return false;
    const recs = Object.values(state?.offices || {}).filter((r) => r.locality_id === t.locality_id && (r.reasons || []).some((r2) => AI_FEED_REASONS.has(String(r2).split(':').pop())));
    const offices = recs.map((r) => {
      const o = (t.loc.offices || []).find((x) => (x.id || x.name) === r.office_id || x.name === r.office_name);
      return { office_id: r.office_id, name: o?.name || r.office_name || r.office_id, roles_missing: r.missing_roles || o?.authority_roles || [] };
    });
    for (const failure of t.finding?.office_failures || []) {
      if (offices.some((o) => o.office_id === failure.office_id || o.name === failure.office)) continue;
      offices.push({ office_id: failure.office_id || null, name: failure.office, roles_missing: failure.roles || [], failure_reasons: failure.reasons || [] });
    }
    if (!offices.length) offices.push({ office_id: null, name: `${t.loc.name} offices`, roles_missing: t.missing_roles || [] });
    const sent = readJSON(`${SENT_DIR}/${t.locality_id}.json`, null);
    const hashes = official.map(pageHash).sort((a, b) => a - b);
    const proofExpectation = String(t.finding?.missing_proof || '').trim();
    const file = `loc-${t.locality_id}.json`;
    const pending = existsSync(`.audit-work/extract-queue/${file}`)
      || existsSync(`.audit-work/extract-out/${file}`)
      || readdirSync('.audit-work/extract-queue').some((name) => name.startsWith(`${file}.claim-`));
    // A proof-targeted boost is a different question even over the same pages —
    // do not let an earlier generic extraction suppress it. Identical questions
    // over identical pages get ONE retry after a miss (pages re-render, sessions
    // vary) — a hit or the 2-attempt cap suppresses the repeat so hopeless
    // page-sets don't burn sessions forever.
    if (pending) return false;
    const sameQuestion = sent?.prompt_version === EXTRACT_PROMPT_VERSION && JSON.stringify(sent.hashes) === JSON.stringify(hashes) && String(sent.proof_expectation || '') === proofExpectation;
    if (sameQuestion && (sent.last_result === 'hit' || (sent.attempts || 1) >= 2)) return false;
    const unit = buildExtractUnit(`loc-${t.locality_id}`, {
      locality_id: t.locality_id, jurisdiction: t.loc.name, state: t.loc.state, county: t.loc.county_name || null, tier: t.tier, offices,
      proof_expectation: proofExpectation || null, outcome_id: outcome?.outcome_id || null, boost_id: outcome?.boost_id || null,
      boost_cls: outcome?.boost_cls || null, finding_type: outcome?.finding_type || null,
    }, official);
    if (!unit) {
      mkdirSync(SENT_DIR, { recursive: true });
      writeFileSync(`${SENT_DIR}/${t.locality_id}.json`, JSON.stringify({ at: Date.now(), hashes, prompt_version: EXTRACT_PROMPT_VERSION, proof_expectation: proofExpectation || null, attempts: (sameQuestion ? (sent.attempts || 1) : 0) + 1, last_result: 'no_windowed_text' }));
      return false;
    }
    enqueueUnit(unit);
    mkdirSync(SENT_DIR, { recursive: true });
    writeFileSync(`${SENT_DIR}/${t.locality_id}.json`, JSON.stringify({ at: Date.now(), hashes, prompt_version: EXTRACT_PROMPT_VERSION, proof_expectation: proofExpectation || null, attempts: (sameQuestion ? (sent.attempts || 1) : 0) + 1, last_result: sameQuestion ? sent.last_result || null : null }));
    emit({ stage: 'ai_extract_feed', address: `${t.loc.name}, ${t.loc.state}`, ok: true, detail: `T${t.tier} still missing → extract unit (${offices.length} office(s), ${unit.meta.pages.length} page(s))` });
    return true;
  } catch { return false; }
}

// Dispatch a claimed gap target to its next untried tier.
async function tierResearch(t, profile, profiles) {
  const { loc, tier } = t;
  const wanted = new Set(t.missing_roles || []);
  const proofTarget = proofTargetFor({ finding: t.finding || null, missing_roles: t.missing_roles || [] });
  t.proof_targeted = Boolean(proofTarget?.proof);
  const row = {
    id: `gap-${loc.id}`, jurisdiction_name: loc.name, state: loc.state,
    jurisdiction_type: loc.jurisdiction_type,
    parent_county_name: loc.parent_county_name || profile?.parent_county?.name || profile?.county_name || loc.county_name,
    demand_weight: 10,
  };
  if (tier <= 2) return research(row, profile, profiles, { wanted, queueClose: false, merge: true, maxPages: tier === 2 ? 40 : 9, deep: tier === 2, proofTarget });
  if (tier === 3) return countyRegionalResearch(row, profile, profiles, wanted, t, proofTarget);
  return altSiteResearch(row, profile, profiles, wanted, proofTarget);
}

export async function researchManualLocality(loc, profile, beforeTier) {
  const profiles = createProfileReader();
  const missing_roles = ['sign_permit', 'zoning', 'building', 'electrical_permit', 'electrical_inspection', 'right_of_way', 'historic_review'];
  let handedOff = false;
  for (const tier of [2, 3, 4]) {
    if (!(await beforeTier(tier))) return null;
    const target = { loc, tier, locality_id: loc.id, missing_roles, reasons: ['no_research'] };
    const { added, pages, rolesGained = [] } = await tierResearch(target, profile, profiles);
    handedOff ||= added > 0;
    if (rolesGained.length < missing_roles.length) {
      handedOff = feedExtractUnit(target, pages, profile, loadOfficeState()) || handedOff;
    }
    if (rolesGained.includes('sign_permit') && rolesGained.includes('zoning')) break;
  }
  return handedOff ? 'handed_to_verifier' : 'no_evidence';
}

function localityIndex() {
  const index = new Map();
  for (const loc of mirrorIter('localities')) index.set(loc.id, loc);
  return index;
}

async function gapPass(profiles, cooldowns, claimed, locById, scan, budget = 8) {
  if (readControl().verification === false) return 0;
  const state = loadOfficeState();
  try {
    runResearchRedrivePass({ scan, cooldowns, claimed, emit, worker: WORKER });
  } catch (e) {
    emit({ stage: 'research_redrive_error', ok: false, detail: String(e?.message || e).slice(0, 140) });
  }
  let open = scan.targets.filter((t) => !claimed.has(`gap-${t.locality_id}`));
  let relaxed = false;
  if (!open.length && scan.cooling.length) {
    // Never idle while unverified, non-exhausted offices remain: ignore the
    // inter-tier cooldown and take the least-recently-tried locality.
    open = scan.cooling.filter((t) => !claimed.has(`gap-${t.locality_id}`));
    relaxed = open.length > 0;
  }
  // The audit lane leads, but hygiene findings are not crawl work: divert a
  // bounded batch to human review and clear them without touching the network.
  // Crawlable boosts for the same locality then merge into one target; after
  // every two ordinary boosts one normal gap target is admitted so the boost
  // backlog cannot starve evidence-producing work.
  const allBoosts = pendingBoosts();
  // Diversion is fleet-wide once-only work. Hold a tiny shared claim while
  // writing the batch so every researcher starting a pass at the same moment
  // does not copy the same first 200 rows into the review log; losers simply
  // leave those rows pending for the next pass (limit 0 = partition only).
  let hygiene = null;
  if (claim('boost-hygiene-diversion', WORKER)) {
    // Re-read under the diversion claim too: the pass snapshot may predate a
    // batch another researcher has just written.
    try { hygiene = divertHygieneBoosts(pendingBoosts(), 200); }
    finally { releaseClaim('boost-hygiene-diversion'); }
  } else hygiene = divertHygieneBoosts(allBoosts, 0);
  if (hygiene.diverted.length) emit({ stage: 'hygiene_boosts_diverted', ok: true, detail: `${hygiene.diverted.length} hygiene boost(s) → review queue${hygiene.deferred.length ? ` · ${hygiene.deferred.length} deferred` : ''}` });
  const boostsPending = hygiene.crawlable.filter((boost) => !claimed.has(`gap-${boost.locality_id}`));
  const boosts = boostTargets(
    boostsPending,
    locById, (id) => nextTierFor(readCooldown(`gap-${id}`), false, RESEARCH_GEN));
  // County providers lead within their own lanes before interleaving; calling
  // prioritizeCountyLane after splicing would group the boosts back into a
  // monolithic lane and defeat the fairness contract.
  open = spliceBoosts(prioritizeCountyLane(boosts), prioritizeCountyLane(open));
  if (!open.length) return 0;
  emit({ stage: 'gap_target_pass', detail: `${scan.targets.length + scan.cooling.length} localities with verification gaps (${open.length} unclaimed${relaxed ? ', cooldown relaxed' : ''}) · ${scan.exhausted.length} exhausted` });
  let worked = 0;
  for (const t of open) {
    if (worked >= budget) break;
    const { loc } = t;
    const label = `${loc.name}, ${loc.state}`;
    const key = `gap-${loc.id}`;
    if (!claim(key, WORKER)) continue;
    // Another researcher may have cleared this boost while the target list was
    // being built. Re-read the incrementally cached done set under the claim
    // before paying even the pause/heartbeat cost for stale work.
    if (t.boost && boostDoneSet().has(t.boost)) { releaseClaim(key); continue; }
    await waitWhilePaused(WORKER, { item: `${TIER_LABEL[t.tier] || 'Researching'} ${label} — ${t.missing_roles.slice(0, 3).join(', ') || 'evidence'}` });
    try {
      // The pass's cooldown snapshot is seconds-to-minutes stale — a
      // fleet-mate may have finished this exact tier meanwhile. Re-read the
      // store under the claim: skip if the planned tier is no longer the
      // next untried one, or if a fresh cooldown landed (relaxed passes
      // skip the cooldown check by design).
      const freshCd = readCooldown(key);
      if (!t.boost && nextTierFor(freshCd, t.attempts > 0, RESEARCH_GEN) !== t.tier) continue;
      if (!t.boost && !t.county_provider && !relaxed && freshCd?.at && Date.now() - new Date(freshCd.at).getTime() < TIER_CD) continue;
      const profile = getProfileById(profiles, loc.jurisdiction_profile_id, loc.state);
      if (!profile || profile.verification_status === 'historical') {
        // Profile gap belongs to relink/sweep — mark the tier done so the
        // locality can still exhaust instead of re-claiming forever.
        const prev = tiersDone(readCooldown(key), t.attempts > 0, RESEARCH_GEN);
        writeCooldown(key, { result: 'none', tier: t.tier, tiers: [...prev, t.tier], result_detail: 'no_profile', gen: RESEARCH_GEN });
        continue;
      }
      emit({ stage: 'gap_target', address: label, detail: `T${t.tier} — ${t.gap_offices} office(s) failing (${[...new Set(t.reasons)].join(', ')}) — missing ${t.missing_roles.join(', ') || 'research'}` });
      const outcome = {
        outcome_id: newOutcomeId(), locality_id: loc.id, jurisdiction: loc.name, state: loc.state,
        tier: t.tier, boost: Boolean(t.boost), boost_id: t.boost || null, boost_ids: t.boost_ids || (t.boost ? [t.boost] : []), boost_cls: t.boostCls || null,
        finding_type: t.finding?.type || null, roles: t.missing_roles || [], phase: 'crawl',
      };
      const { result, added, rolesGained, pages } = await tierResearch(t, profile, profiles);
      // Feed the AI evidence lane whenever wanted roles are still unproven —
      // not only when nothing was added. Junk nav-quotes counted as "added"
      // used to lock the lane out; what counts is verifier-passing evidence
      // for the missing roles. The pages are already fetched either way.
      const missingRoles = t.missing_roles || [];
      const uncovered = missingRoles.filter((r) => !(rolesGained || []).includes(r));
      const shouldFeed = missingRoles.length ? uncovered.length > 0 : added === 0;
      const extractQueued = shouldFeed ? feedExtractUnit(t, pages, profile, state, outcome) : false;
      appendResearchOutcome({
        ...outcome, result, added, evidence_found: added > 0, proof_targeted: Boolean(t.proof_targeted),
        extract_queued: extractQueued, pending_extract: extractQueued,
      });
      const prev = tiersDone(readCooldown(key), t.attempts > 0, RESEARCH_GEN);
      const tiers = [...new Set([...prev, t.tier])];
      writeCooldown(key, { result: added > 0 ? 'new' : 'none', tier: t.tier, tiers, result_detail: result, exhausted: tiers.length >= GAP_TIERS, gen: RESEARCH_GEN });
      // The checker re-judges only when this crawl actually added evidence;
      // empty crawls must not keep re-prioritising the same locality.
      if (added > 0) try { appendFileSync(VERIFY_FIRST, JSON.stringify({ name: loc.name, state: loc.state, at: Date.now(), tier: t.tier, result }) + '\n'); } catch {}
      emit({ stage: 'gap_target_done', address: label, ok: added > 0, detail: `T${t.tier} ${result}${added > 0 ? ` +${added} role evidence` : ''}${tiers.length >= GAP_TIERS ? ' — all tiers tried' : ''}${t.boost ? ` — audit fix (${t.boostCls})` : ''}${added > 0 ? ' → verify-first' : ''}` });
      if (t.boost) for (const bid of (t.boost_ids?.length ? t.boost_ids : [t.boost])) markBoostDone(bid);
      worked++;
    } catch (e) { emit({ stage: 'gap_target_error', address: label, ok: false, detail: String(e?.message || e).slice(0, 140) }); }
    finally { releaseClaim(key); }
    await sleep(backlogSleep(SLEEP));
  }
  return worked;
}

// Redrive admissions must not depend on how long the one active researcher is
// busy crawling boost targets. This timer runs alongside the work loop; the
// fleet-wide pass lock does the dedupe, while lastScan bounds the expensive
// locality scan to at most once per REDRIVE_PASS_MS in this process.
function startResearchRedriveTimer() {
  let scanning = false;
  let lastScan = 0;
  const tick = () => {
    const now = Date.now();
    if (scanning || now - lastScan < REDRIVE_PASS_MS) return;
    const control = readControl();
    if (control.state !== 'running' || control.verification === false || (control.guard_paused || []).includes(WORKER)) return;
    if (now < (readRedriveState().next_pass_at || 0)) return;
    scanning = true;
    lastScan = now;
    try {
      const cooldownsNow = readCooldowns();
      const locIndex = localityIndex();
      const scan = gapTargetScanWithLookup(loadOfficeState(), (id) => locIndex.get(id), cooldownsNow, now);
      runResearchRedrivePass({ scan, cooldowns: cooldownsNow, claimed: claimedIds(), now, emit, worker: WORKER });
    } catch (e) {
      emit({ stage: 'research_redrive_error', ok: false, detail: String(e?.message || e).slice(0, 140) });
    } finally {
      scanning = false;
    }
  };
  const timer = setInterval(tick, Math.min(5000, REDRIVE_PASS_MS));
  timer.unref?.();
  tick();
}

function boostStamp() {
  try { const s = statSync(BOOST_FILE); return `${s.size}:${s.mtimeMs}`; } catch { return ''; }
}

export async function waitForResearchWork(startStamp, readStamp = boostStamp, pause = sleep) {
  for (let i = 0; i < 30 && readStamp() === startStamp; i++) await pause(10000);
}

async function main() {
  const migrated = migrateSliceClaims();
  emit({ stage: 'office_res_boot', address: 'local researcher', ok: true, start: true, detail: `deterministic local research v2 — sitemap + PDF evidence + directory parse + county fallback · ZERO spend · shared claims${migrated ? ` (migrated ${migrated} slice cooldowns)` : ''}` });
  startResearchRedriveTimer();
  do {
    await waitWhilePaused(WORKER, { item: 'research pass' });
    const passStamp = boostStamp();
    const profiles = createProfileReader();
    const cooldowns = readCooldowns();
    const claimed = claimedIds();
    // Queue candidates the same order the fleet drains them — gap targets
    // first, then queue rows by demand, then office fulfillment.
    const state = loadOfficeState();
    const locIndex = localityIndex();
    const gapScan = gapTargetScanWithLookup(state, (id) => locIndex.get(id), cooldowns);
    // Cooling targets are still work — the no-idle fallback claims them —
    // so the controller's work gate counts targets + cooling, not just
    // ready-now targets.
    const gapOpen = [...gapScan.targets, ...gapScan.cooling].filter((t) => !claimed.has(`gap-${t.locality_id}`)).length;
    const queueWhere = { status: ['not_started', 'partial_gaps'] };
    const queueOpen = countQueueCandidates(mirrorIter('queue', queueWhere), cooldowns, claimed);
    const fulfillOpen = scanFulfillCandidates(locIndex.values(), cooldowns, Date.now(), 0, claimed).openCount;
    const byTier = {};
    for (const t of [...gapScan.targets, ...gapScan.cooling]) byTier[t.tier] = (byTier[t.tier] || 0) + 1;
    const boostsPending = pendingBoosts().filter((boost) => !claimed.has(`gap-${boost.locality_id}`));
    publishTargets({ gap: gapOpen, queue: queueOpen, fulfill: fulfillOpen, cooling: gapScan.cooling.length, exhausted: gapScan.exhausted.length, audit_boost: boostTargets(boostsPending, locIndex, () => 2).length, next_release: gapScan.nextRelease ? new Date(gapScan.nextRelease).toISOString() : null, tiers: byTier });
    // Verification gap targeting comes FIRST — unblocking needs_verification
    // offices outranks widening the discovery queue.
    const gapWorked = await gapPass(profiles, cooldowns, claimed, locIndex, gapScan).catch((e) => {
      emit({ stage: 'gap_target_error', detail: String(e?.message || e).slice(0, 140) });
      return 0;
    });
    const profileOf = (row) => profiles.findByJurisdiction(row.jurisdiction_name, row.state);
    const pending = selectQueueCandidates(
      mirrorIter('queue', queueWhere, { orderBy: 'demand_weight_desc' }),
      cooldowns,
      Date.now(),
      true,
    );
    const firstPending = pending.next();
    if (firstPending.done) {
      // Self-balancing: the research queue only holds ~500 rows total — when
      // it's dry, fulfill office contact records instead of idling.
      const didWork = await fulfillPass(profiles, cooldowns, claimed).catch(() => false);
      if (!didWork && !gapWorked) {
        emit({ stage: 'office_res_idle', address: 'local researcher', ok: true, detail: 'queue empty · offices fulfilled — standing by' });
        if (ONCE) break;
        heartbeat(WORKER, 'idle', 'no work');
        await waitForResearchWork(passStamp);
      }
      if (ONCE) break;
      continue;
    }
    let worked = 0;
    for (const row of (function* () { yield firstPending.value; yield* pending; })()) {
      if (worked >= 200) break;
      const key = claimKey(row);
      if (!claim(key, WORKER)) continue;
      await waitWhilePaused(WORKER, { item: row.jurisdiction_name });
      try {
        const { result } = await research(row, profileOf(row), profiles, { merge: true });
        writeCooldown(key, { result });
        worked++;
      } catch (e) { emit({ stage: 'office_res_error', address: `${row.jurisdiction_name}, ${row.state}`, ok: false, detail: String(e?.message || e).slice(0, 140) }); }
      finally { releaseClaim(key); }
      await sleep(backlogSleep(SLEEP));
    }
    // Everything pending is claimed by fleet-mates — wait out their work
    // instead of spinning on the claims directory.
    if (!worked && !ONCE) { heartbeat(WORKER, 'idle', 'work claimed'); await sleep(30000); }
    if (ONCE) break;
  } while (true);
}
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMain) main().catch((e) => { emit({ stage: 'office_res_error', address: 'local researcher', ok: false, detail: String(e?.message || e).slice(0, 160) }); process.exit(1); });
