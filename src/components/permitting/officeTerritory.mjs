// Turns a provider's published territory list into a reviewed set of
// jurisdictions. Nothing is guessed: unclear names stay ambiguous, a county
// never brings in its towns, and every line gets exactly one result.
const TYPES = ["township", "village", "city", "county", "town"];
const STATES = {oh:"OH", ohio:"OH", ky:"KY", kentucky:"KY"};
const norm = v => String(v || "").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ")
  .replace(/\btwps?\b/g, "township").replace(/\btownships\b/g, "township").replace(/\bco\b/g, "county").replace(/\bvlg\b/g, "village")
  .replace(/\bst\b/g, "saint").replace(/\bmt\b/g, "mount").replace(/\bft\b/g, "fort").replace(/\s+/g, " ").trim();

function identity(value) {
  let words = norm(value).split(" ");
  let type = "", prefix = "";
  if (words.length > 2 && words[1] === "of" && TYPES.includes(words[0])) { type = prefix = words[0]; words = words.slice(2); }
  const name = words.join(" ");
  if (!prefix && words.length > 1 && TYPES.includes(words.at(-1))) { type = words.at(-1); words = words.slice(0, -1); }
  return {name, prefix, base:words.join(" "), type:type === "town" ? "" : type};
}

const counties = loc => String(loc.county_name || "").split(/\/|,|;|\band\b/i).map(c => identity(c).base).filter(Boolean);
const LIMIT = /\bunincorporated\b(?: areas?| parts?| portions?)?(?: (?:of|in))?/ig;
const isCounty = value => identity(value).type === "county";

// "Lake Township, Stark County" is one place; "Lake Township, Canton" is two.
export function parseTerritory(text) {
  const entries = [];
  let heading = "", headingLimit = false;
  for (const raw of String(text || "").split(/\r?\n|;|\u2022/)) {
    let line = raw.replace(/^\s*(?:[-*\u2013]|\d+[.)])\s*/, "").trim();
    if (!line) continue;
    const limited = /\bunincorporated\b/i.test(line);
    const head = line.match(/^(.+?\b(?:county|co\.?))\b[^:,]*:\s*(.*)$/i);
    if (head) { heading = identity(head[1].replace(LIMIT, "")).base; headingLimit = limited; line = head[2]; if (!line) continue; }
    const parts = line.split(/\b(?:except(?:ing)?(?: for)?|excluding|excludes|not including|but not)\b:?/i);
    parts.forEach((part, index) => {
      let last = null;
      for (const piece of part.split(/,|\t|\)\s*(?=\S)|(?<=\b(?:townships?|twps?\.?|city|village|county))\s+and\s+/i)) {
        const [name, inside = ""] = piece.replace(/\)\s*$/, "").split("(");
        const cleaned = name.replace(LIMIT, "").replace(/\b(?:all of|only)\b/ig, "").replace(/^\s*and\s+/i, "").trim();
        const state = STATES[norm(cleaned)];
        if (state && last) { last.state = state; continue; }
        if (last && !last.county && isCounty(cleaned) && identity(last.text).type !== "county") { last.county = cleaned.split("/").map(c => identity(c).base).join("/"); continue; }
        if (!norm(cleaned)) continue;
        last = {text:cleaned, county:heading, state:STATES[norm(inside)] || "", excluded:index > 0, unincorporated:limited || headingLimit};
        if (inside && !last.state) last.county = identity(inside).base;
        entries.push(last);
      }
    });
  }
  return entries;
}

export function matchTerritory(text, localities, {state, unincorporated = false, connected = new Map()} = {}) {
  const rows = localities.filter(l => l.id && !l.duplicate_of && l.state === state)
    .map(loc => ({loc, ...identity(loc.name), type:loc.jurisdiction_type || identity(loc.name).type}));
  const entries = parseTerritory(text);
  // If any line is limited to unincorporated areas, treat the whole list that way.
  const limited = unincorporated || entries.some(e => e.unincorporated);
  const results = entries.map((entry, index) => {
    const want = identity(entry.text);
    const base = {index, text:entry.text, county:entry.county, limited, candidates:[], note:""};
    if (entry.state && entry.state !== state) return {...base, status:"unmatched", note:`Listed for ${entry.state}, not ${state}`};
    // Some names end in a type word: "Union City" may be a village, and is
    // never "the city of Union".
    const named = rows.filter(r => /\b(?:City|Village)$/.test(r.loc.name) && r.name === want.name && (!want.prefix || r.type === want.prefix));
    let found = named.length ? named : rows.filter(r => r.base === want.base && (!want.type || r.type === want.type));
    if (!want.type && found.some(r => r.type !== "county")) found = found.filter(r => r.type !== "county");
    if (entry.county && want.type !== "county") {
      const inCounty = found.filter(r => entry.county.split("/").some(c => counties(r.loc).includes(c)));
      const unknown = found.filter(r => !counties(r.loc).length);
      if (inCounty.length) found = inCounty;
      else if (unknown.length) return {...base, status:"ambiguous", candidates:unknown.map(r => r.loc), note:"County isn't recorded for this place"};
      else return {...base, status:"unmatched", note:found.length ? "Found only in another county" : "No match"};
    }
    const candidates = found.map(r => r.loc);
    if (!candidates.length) return {...base, status:entry.excluded ? "excluded" : "unmatched", note:entry.excluded ? "Excluded by the list" : "No match"};
    if (entry.excluded) return {...base, status:"excluded", candidates, note:"Excluded by the list"};
    if (candidates.length > 1) return {...base, status:"ambiguous", candidates, note:"More than one place has this name"};
    return {...base, status:"matched", candidates};
  });
  // An exclusion anywhere in the list beats an inclusion.
  const excluded = new Set(results.filter(r => r.status === "excluded").flatMap(r => r.candidates.map(l => l.id)));
  const seen = new Set();
  return results.map(r => r.status === "matched" ? settle(r, r.candidates[0], {excluded, seen, connected}) : r);
}

function settle(result, loc, {excluded = new Set(), seen = new Set(), connected = new Map()} = {}) {
  if (excluded.has(loc.id)) return {...result, status:"excluded", note:"Also listed as an exception"};
  if (seen.has(loc.id)) return {...result, status:"duplicate", note:"Listed more than once"};
  seen.add(loc.id);
  if (result.limited && ["city", "village"].includes(loc.jurisdiction_type || identity(loc.name).type))
    return {...result, status:"conflict", note:"The list covers unincorporated areas only"};
  if (connected.get(loc.id) === "same") return {...result, status:"duplicate", note:"Already connected"};
  return {...result, note:connected.has(loc.id) ? "Another provider is also recorded here" :
    loc.jurisdiction_type === "county" ? "County only. Its cities and villages aren't added" : ""};
}

// A person's choice for an ambiguous line still has to pass the same limits.
export function chooseTerritory(results, index, localityId) {
  const excluded = new Set(results.filter(r => r.status === "excluded").flatMap(r => r.candidates.map(l => l.id)));
  const seen = new Set(results.filter(r => r.index !== index && r.status === "matched").map(r => (r.chosen || r.candidates[0]).id));
  return results.map(r => {
    if (r.index !== index) return r;
    const loc = r.candidates.find(l => l.id === localityId);
    if (!loc) return r;
    return {...settle({...r, status:"matched"}, loc, {excluded, seen}), chosen:loc};
  });
}

export const territoryIds = results => results.filter(r => r.status === "matched").map(r => (r.chosen || r.candidates[0]).id);
