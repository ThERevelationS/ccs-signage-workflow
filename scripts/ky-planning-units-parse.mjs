#!/usr/bin/env node
// Parse KYTC "Planning Units 2010" (pdftotext -layout) into structured records.
import fs from 'node:fs';

const text = fs.readFileSync('.audit-work/ky-planning/units-2010.txt', 'utf8');
const pages = text.split('\f');
const records = [];

for (const page of pages) {
  const lines = page.split('\n');
  let cur = null;
  const flush = () => { if (cur) records.push(cur); cur = null; };
  for (const line of lines) {
    if (/Planning Unit Type/.test(line)) {
      flush();
      cur = { header: line, body: [] };
    } else if (cur) {
      cur.body.push(line);
    }
  }
  flush();
}

const parsed = [];
for (const rec of records) {
  // The header line (possibly wrapped) = header + first body lines up to 'Contact Info'/'KYTCDistrict'
  const headBlock = [rec.header, ...rec.body.slice(0, 3)].join(' ');
  const beforeType = rec.header.split(/Planning Unit Type/)[0].trim();
  const cols = beforeType.split(/\s{2,}/).map(s => s.trim()).filter(Boolean);
  let county = '', cities = [], unit = '';
  if (cols.length >= 2) {
    county = cols[0];
    unit = cols[cols.length - 1];
    cities = cols.slice(1, -1);
  } else if (cols.length === 1) {
    county = cols[0];
  }
  const typeM = headBlock.match(/Planning Unit Type\s+(City Independent|County Independent|Joint City-County|Joint|Independent)?\s*ADD:\s*([A-Z /]+?)(?:\s+KYTCDistrict|\s+www\.|\s+Last|$)/i);
  const body = rec.body.join('\n');
  const zonM = body.match(/Zoning:\s+(Yes|No)\b/i) || rec.header.match(/Zoning:\s+(Yes|No)\b/i);
  // coverage word appears in the row under zoning: search near 'Zoning' line region
  const covM = body.match(/\b(Citywide|Countywide)\b/i);
  const phoneM = body.match(/(\(?\d{3}\)?[.\s]\d{3}[.\-\s]\d{4})/);
  const emailM = body.match(/([\w.\-]+@[\w.\-]+\.\w{2,})/);
  parsed.push({
    county, cities, unit,
    unit_type: typeM ? typeM[1].trim() : '',
    add: typeM ? typeM[2].trim() : '',
    zoning: zonM ? zonM[1] : '',
    zoning_coverage: covM ? covM[1] : '',
    phone: phoneM ? phoneM[1] : '',
    email: emailM ? emailM[1] : '',
  });
}

fs.writeFileSync('.audit-work/ky-planning/units-2010.json', JSON.stringify(parsed, null, 1));
console.log('records:', parsed.length);
console.log('zoning yes:', parsed.filter(r => /^yes/i.test(r.zoning)).length, '| no:', parsed.filter(r => /^no/i.test(r.zoning)).length, '| blank:', parsed.filter(r => !r.zoning).length);
console.log('missing county:', parsed.filter(r => !r.county).length, '| missing unit:', parsed.filter(r => !r.unit).length);
console.log('distinct counties:', new Set(parsed.map(r => r.county)).size);
const allCities = parsed.flatMap(r => r.cities);
console.log('cities captured:', allCities.length, 'sample:', allCities.slice(0, 10).join(', '));
for (const r of parsed.slice(0, 5)) console.log(` ${r.county} | [${r.cities}] | ${r.unit} | ${r.unit_type} | zoning=${r.zoning}`);
