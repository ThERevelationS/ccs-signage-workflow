// Kentucky planning-unit resolution model, from the KYTC statewide inventory of local
// planning units ("Planning Units 2010", transportation.ky.gov, biennial update process)
// cross-checked against the current KADIS county planning directory.
// Legal frame: KRS Chapter 100 — zoning exists only within a planning unit that first
// adopts a comprehensive plan (KRS 100.133/.201); enforcement officer per KRS 100.271.
import fs from 'node:fs';

export const KYTC_UNITS_URL = 'https://transportation.ky.gov/planning/documents/planning%20units%202010%20all%20lists.pdf';
export const KADIS_URL = 'https://kadisonline.org/planning-zoning/';

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

// The real 120 Kentucky counties — filters page-header junk that the PDF parser
// picks up ("LINCOLN TRAIL", "District: 4") and normalizes source typos.
export const KY_COUNTIES = new Set(('adair allen anderson ballard barren bath bell boone bourbon boyd boyle bracken breathitt breckinridge bullitt butler caldwell calloway campbell carlisle carroll carter casey christian clark clay clinton crittenden cumberland daviess edmonson elliott estill fayette fleming floyd franklin fulton gallatin garrard grant graves grayson green greenup hancock hardin harlan harrison hart henderson henry hickman hopkins jackson jefferson jessamine johnson kenton knott knox larue laurel lawrence lee leslie letcher lewis lincoln livingston logan lyon madison magoffin marion marshall martin mason mccracken mccreary mclean meade menifee mercer metcalfe monroe montgomery morgan muhlenberg nelson nicholas ohio oldham owen owsley pendleton perry pike powell pulaski robertson rockcastle rowan russell scott shelby simpson spencer taylor todd trigg trimble union warren washington wayne webster whitley wolfe woodford').split(' '));

const fixCounty = (k) => k.replace(/breckenridge/, 'breckinridge').replace(/meniffee/, 'menifee').replace(/bradsfordville/, 'bradfordsville');

export function loadKyPlanningUnits(path = '.audit-work/ky-planning/units-2010.json') {
  const raw = JSON.parse(fs.readFileSync(path, 'utf8'));
  // dedupe: the compilation repeats each record across district sections
  const seen = new Set();
  const units = [];
  for (const u of raw) {
    const key = `${norm(u.county)}|${norm(u.unit)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    units.push(u);
  }
  const noneCounties = new Set();
  const cityMap = {}; // normalized city -> unit record
  const countyWide = {}; // normalized county -> unit (countywide zoning)
  const jointUnits = [];
  for (const u of units) {
    const countyKey = fixCounty(norm(u.county));
    if (!KY_COUNTIES.has(countyKey)) continue;
    if (/^NONE/i.test(u.unit)) { noneCounties.add(countyKey); continue; }
    const zoned = /^yes/i.test(u.zoning);
    const rec = { ...u, zoned, countyKey };
    // city-independent units: explicit city columns identify the covered city
    for (const c of u.cities.map(x=>fixCounty(x))) {
      const k = norm(c);
      if (k && k.length > 2 && !/^(mpo|n a)$/.test(k) && !cityMap[k]) cityMap[k] = rec;
    }
    // joint units named "<City>-<County>" or "<City1>-<City2>-<County>" — the leading
    // non-county tokens are member cities. Inverted "Bourbon/Paris" style: tokens after
    // the county name are cities.
    if (/joint|metropolitan/i.test(u.unit) || /joint/i.test(u.unit_type)) {
      jointUnits.push(rec);
      const head = u.unit.split(/\s+(?:Planning|Zoning|Joint|Commission|&|and)\b/i)[0];
      const tokens = head.split(/[-\/]/).map(s => s.trim()).filter(s => /^[A-Z]/.test(s) && s.length > 2);
      for (const t of tokens) {
        const k = norm(t);
        if (!k || k === 'joint' || k === 'city' || /county/.test(k)) continue;
        if (k === countyKey) continue;
        if (!cityMap[k]) cityMap[k] = rec;
      }
    }
    // countywide units cover the county row itself (unincorporated area)
    if (/countywide/i.test(u.zoning_coverage) || (/county/i.test(u.unit) && zoned)) {
      if (!countyWide[countyKey]) countyWide[countyKey] = rec;
    }
  }
  return { units, noneCounties, cityMap, countyWide, jointUnits };
}

// KADIS county keys (current directory presence) — parsed from the saved page extraction.
export function loadKadisCounties(path = '.audit-work/ky-planning/kadis-counties.json') {
  try { return new Set(JSON.parse(fs.readFileSync(path, 'utf8'))); } catch { return new Set(); }
}
