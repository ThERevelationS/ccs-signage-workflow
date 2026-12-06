// Conservative office-name cleaner for scraped junk: page-navigation text
// glued onto a role ("HALL RENTALS Zoning Office"), doubled words
// ("Planning Planning Commission"), and generic role-label placeholders.
// Used by the needs-a-person cleanup script and its known-answer tests.
// Conservative by contract: it only strips a closed list of known boilerplate
// from the FRONT of the name — anything else is left untouched.

// Only unambiguous navigation/scrape glue — words that could begin a real
// office name (community, business, planning, village) stay out on purpose.
const NAV_PREFIXES = [
  'hall rentals', 'contact us', 'quick links', 'online services',
  'how do i', 'staff directory', 'document center', 'pay now', 'sign in',
  'log in', 'skip to main content', 'skip to content', 'skip to',
  'back to top', 'site map', 'sitemap', 'main menu',
  'frequently asked questions', 'faq',
  'city auditor archive', 'county auditor archive',
  'village administrative office', 'an official', 'owners', 'commissions',
  'services',
].sort((a, b) => b.length - a.length); // longest first — 'quick links' before 'quick'

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// Whole-name generic labels — a name that says only "zoning office" or "sign
// permit issuer" is a placeholder for a role, not a discovered office.
const GENERIC_NAMES = new Set([
  'office', 'official', 'inspector', 'department', 'dept', 'authority',
  'staff', 'contact', 'administration', 'administrator', 'clerk', 'permit',
  'permits', 'zoning', 'an official',
  'zoning office', 'permit office', 'sign permit office', 'sign permit issuer',
  'permit issuer', 'zoning authority', 'permit authority',
  'building dept', 'planning office', 'planning authority', 'street dept',
  'electrical office', 'electrical inspector', 'electrical inspection',
  'historic review office', 'historic review authority',
  'historic/design review authority', 'historic / design review authority',
  'historic and design review authority', 'historic district office',
  'right-of-way office', 'right of way office', 'row office',
]);
export function isGenericOfficeName(name) {
  const n = norm(name);
  if (!n) return true;
  if (GENERIC_NAMES.has(n)) return true;
  const words = n.split(' ');
  return words.length === 1 && /^(office|official|inspector|department|dept|authority|staff|clerk|contact|administrator|administration)$/.test(n);
}

// Strip known boilerplate prefixes, collapse doubled words, report what came
// off. Returns { clean, generic, stripped[] }.
export function cleanOfficeName(raw) {
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  const stripped = [];
  if (!s) return { clean: '', generic: true, stripped };
  let low = s.toLowerCase();
  for (;;) {
    const hit = NAV_PREFIXES.find((p) => low.startsWith(p + ' '));
    if (!hit) break;
    s = s.slice(hit.length).trim();
    stripped.push(hit);
    low = s.toLowerCase();
    if (!s) break;
  }
  // Collapse doubled consecutive words — "Planning Planning Commission".
  const dedup = [];
  for (const w of s.split(' ')) {
    if (dedup.length && dedup[dedup.length - 1].toLowerCase() === w.toLowerCase()) continue;
    dedup.push(w);
  }
  s = dedup.join(' ').trim();
  return { clean: s, generic: isGenericOfficeName(s), stripped };
}

// Placeholder offices are jurisdiction-name + a generic role label
// ("Eden Township Sign permit office", "Sign permit issuer") — synthetic
// stubs a real office can absorb. Strip the locality's own words from the
// front; if what remains is generic, it's a placeholder.
// Role-template placeholders: names that are nothing but role vocabulary
// plus a template suffix — "Right-of-way authority", "Electrical inspection
// office", "Holmes Building office" (optional locality prefix). Real
// providers end in department/commission/board/etc., not these stubs.
const ROLE_TOKENS = /^(sign|permits?|permitting|zoning|buildings?|electrical|electric|inspections?|right|of|way|historic|review|planning|land|use|code|entitlement|development|services|construction|licensing|licenses?|subdivision|engineer|engineering)$/i;
export function isRoleTemplateName(name, locName) {
  const cleaned = cleanOfficeName(name).clean;
  if (!cleaned) return false;
  let words = cleaned.split(/[\s-]+/); // 'Right-of-way authority' → right/of/way/authority
  const locWords = new Set(norm(locName).split(' ').filter((w) => w && !/^(city|village|township|of|the)$/i.test(w)));
  while (words.length && (locWords.has(words[0].toLowerCase()) || /^(city|village|township|of|the)$/i.test(words[0]))) words = words.slice(1);
  if (words.length < 2) return false;
  if (!/^(authority|office|issuer)$/i.test(words[words.length - 1])) return false;
  return words.slice(0, -1).every((w) => ROLE_TOKENS.test(w));
}

// ── Wide seed-template classification (office records only) ──────────────
// Measured 2026-12-04: 65% of offices blocked solely by
// office_name_absent_from_evidence were false blocks — seeded template
// guesses like "Ross Township Zoning Commission" or "X County Building
// Department" fell into the token-binding path, which they can never satisfy
// because real evidence rarely repeats the exact template words. The rename
// path is the designed treatment for exactly these records: verification
// still requires the entry to name a solid real provider plus every other
// gate, the judge, and the live re-fetch — this classification only decides
// WHICH check applies. ASYMMETRIC BY DESIGN: the same string is wide-template
// as an office RECORD but counts as a solid provider when evidence names it —
// a seeded guess awaiting evidence vs. an evidenced real institution.
const BODY_SUFFIX_TOKENS = /^(authority|office|issuer|commission|department|dept|board|administrator|division|official|inspector|officer|committee)$/i;
export function isSeedTemplateOfficeName(name, locName) {
  const cleaned = cleanOfficeName(name).clean;
  if (!cleaned) return false;
  let words = cleaned.split(/[\s-]+/);
  const locWords = new Set(norm(locName).split(' ').filter((w) => w && !/^(city|village|township|of|the)$/i.test(w)));
  while (words.length && (locWords.has(words[0].toLowerCase()) || /^(city|village|township|of|the)$/i.test(words[0]))) words = words.slice(1);
  if (words.length < 2) return false;
  // Degenerate case: nothing but role vocabulary end to end, no body noun at
  // all ("Village of X Planning & Zoning") — pure template.
  if (words.every((w) => ROLE_TOKENS.test(w) || /^(&|and)$/i.test(w))) return true;
  if (!BODY_SUFFIX_TOKENS.test(words[words.length - 1])) return false;
  // Every preceding word must be role/template vocabulary — a distinctive
  // non-template word ("Roberts", "Tri-County", "Main Street", "Area") means
  // this is a discovered provider name, not a seeded guess.
  return words.slice(0, -1).every((w) => ROLE_TOKENS.test(w) || /^(&|and)$/i.test(w));
}

export function isPlaceholderOffice(name, locName) {
  const cleaned = cleanOfficeName(name).clean;
  if (isGenericOfficeName(cleaned)) return true;
  if (isRoleTemplateName(name, locName)) return true;
  const locWords = new Set(norm(locName).split(' ').filter((w) => w && !/^(city|village|township|of|the)$/i.test(w)));
  const words = cleaned.split(' ');
  let i = 0;
  while (i < words.length && (locWords.has(words[i].toLowerCase()) || /^(city|village|township|of|the)$/i.test(words[i]))) i++;
  return i > 0 && isGenericOfficeName(words.slice(i).join(' '));
}

// ── Non-permitting bodies ────────────────────────────────────────────────
// An office is only retired as non-permit when its own (cleaned) name says
// so — evidence reasons alone never retire anything. Clerk offices are
// protected: in small KY/OH cities the city clerk issues permits; only
// "clerk of courts" is a non-permit body.
const NON_PERMIT_RE = /police|sheriff|marshal\b|clerk of courts|\bcourts?\b|auditor|treasurer|property tax|adamh|health board|board of health|civil service|civil rights|human relations|elections?|board of elections|liquor control|liquor|lottery|ethics commission|airport|library|school|fire\b|fire dept|ems\b|emergency medical|parks\b|park (district|department|dept|and recreation|recreation)|recreation|cemetery|coroner|prosecutor|probate|common pleas/i;
// Any permitting token in the name disqualifies a non-permit verdict — a
// "Police Department Public Works Department" contains a real office.
const PERMIT_TOKEN_RE = /building|zoning|planning|permits?|inspection|engineer|public works|service|street|road|historic|design review|code/i;
export function isNonPermitOfficeName(name) {
  const { clean } = cleanOfficeName(name);
  if (!clean || isGenericOfficeName(clean)) return false; // placeholders never retire
  if (/\bclerk\b/i.test(clean) && !/clerk of courts|courts? clerk/i.test(clean)) return false; // city clerks issue permits
  return NON_PERMIT_RE.test(clean) && !PERMIT_TOKEN_RE.test(clean);
}

// ── Concatenation artifacts ──────────────────────────────────────────────
// Extraction glue: a non-permitting division/entity name fused onto the
// front of a permitting body — measured in production research at scale:
//   "Pond Management Commercial Building Department"  (19 jurisdictions)
//   "Park District Planning Commission"               (26)
//   "Storm Water Management Planning Commission"      (10)
//   "Cemetery News Zoning Inspector"                  (12)
//   "Recreation Commission Planning Commission"        (5)
// No such office exists — the composite is fabricated, so it can never be
// verified against reality. Distinct from isNonPermitOfficeName: that
// retires REAL bodies outside permitting scope; this retires names that are
// not offices at all. Detection shape: starts with a non-permitting division
// starter, then a permitting anchor appears later in the name. The locality
// strip first is what protects real place names — "Brook Park Building
// Department" in Brook Park reduces to "Building Department", no starter.
const CONCAT_STARTER_RE = /^(pond|stormwater|storm\s+water|cemetery|recreation|trash|refuse|mosquito|swimming|golf|arena|sledding|concessions?|park\s+(district|board|rentals)|parks\s+(district|board)|water\s+(treatment|billing)|utility\s+billing|sanitation)\b/i;
const CONCAT_ANCHOR_RE = /\b(commission|department|dept|board|authority|office|division|inspector|zoning|building|planning|permits?|electrical|historic|clerk)\b/i;
export function isConcatenatedOfficeName(name, locName) {
  const { clean } = cleanOfficeName(name);
  if (!clean) return false;
  let words = clean.split(' ');
  if (locName) {
    const locWords = new Set(norm(locName).split(' ').filter((w) => w && !/^(city|village|township|of|the)$/i.test(w)));
    while (words.length && (locWords.has(words[0].toLowerCase()) || /^(city|village|township|of|the)$/i.test(words[0]))) words = words.slice(1);
  }
  const rest = words.join(' ');
  const starter = rest.match(CONCAT_STARTER_RE);
  if (!starter) return false;
  const tail = rest.slice(starter[0].length);
  return CONCAT_ANCHOR_RE.test(tail);
}

// An attested institutional label or official title, not a seed/output
// placeholder. Source binding is checked separately by the extractor.
export function isExtractionProvider(name, jurisdiction) {
  const { clean, generic } = cleanOfficeName(name);
  return !generic && clean.length <= 120
    && !/\b(?:offices|unknown|not found|not stated|unnamed)\s*$/i.test(clean)
    && !isPlaceholderOffice(clean, jurisdiction)
    && !isNonPermitOfficeName(clean) && !isConcatenatedOfficeName(clean, jurisdiction)
    && (/\b(?:department|dept|division|office|bureau|commission|board|district|authority|inspector|official|administrator|engineer|clerk|officer|council|agency|services|associates|consulting|group|inc|llc|public works|planning (?:&|and) zoning)\b/i.test(clean)
      || /^[A-Z]{3,8}$/.test(clean));
}

// ── Merge receivers ──────────────────────────────────────────────────────
// A placeholder may only merge into an office whose name actually matches
// the role it would absorb — a clerk or police dept can never carry
// historic_review evidence for the placeholder.
const ROLE_NAME_TOKENS = {
  historic_review: /historic|landmark|design review|architectural review|preservation/i,
  zoning: /zoning|planning/i,
  planning: /planning|zoning|comprehensive/i,
  right_of_way: /engineer|public works|street|road|service departments?|services dept|odot|kytc|highway/i,
  building: /building|inspection|code|housing/i,
  electrical_permit: /building|inspection|code|electric/i,
  electrical_inspection: /building|inspection|code|electric/i,
  sign_permit: /building|zoning|planning|permits?|inspection|code|sign/i,
  transportation: /engineer|public works|street|road|odot|kytc/i,
  other: null, // 'other' never auto-merges
};
export function receiverOkForRole(receiver, role, locName) {
  const name = String(receiver?.name || '');
  if (/\t/.test(name)) return false;                        // tab-glued person names
  const c = cleanOfficeName(name);
  if (!c.clean || c.generic) return false;                  // junk/generic names
  if (isPlaceholderOffice(name, locName)) return false;     // placeholders can't absorb
  if (isNonPermitOfficeName(name)) return false;            // non-permit bodies can't absorb
  const re = ROLE_NAME_TOKENS[role];
  return re ? re.test(c.clean) : false;
}
