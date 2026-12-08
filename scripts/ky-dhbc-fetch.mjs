#!/usr/bin/env node
// Fetch DHBC per-county inspector sheets and extract the Local Building /
// Local Electrical blocks. Output: .audit-work/ky-dhbc/parsed.json
import fs from 'node:fs';
import path from 'node:path';

const DIR = '.audit-work/ky-dhbc';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPdf(county) {
  const file = path.join(DIR, `${county}.pdf`);
  if (fs.existsSync(file) && fs.statSync(file).size > 5000) return file;
  const url = `https://dhbc.ky.gov/Documents/${encodeURIComponent(county)}%20County.pdf`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) return null;
  fs.writeFileSync(file, buf);
  return file;
}

async function parsePdf(pdfjs, file) {
  try {
    const doc = await pdfjs.getDocument(file).promise;
    let text = '';
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      // group items into lines by y coordinate
      const lines = new Map();
      for (const it of tc.items) {
        const y = Math.round(it.transform?.[5] || 0);
        const line = lines.get(y) || [];
        line.push({ x: it.transform?.[4] || 0, str: it.str });
        lines.set(y, line);
      }
      const ordered = [...lines.entries()].sort((a, b) => b[0] - a[0]);
      for (const [, items] of ordered) text += items.sort((a, b) => a.x - b.x).map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim() + '\n';
    }
    return text;
  } catch {
    return null;
  }
}

function extractBlocks(text) {
  // Sections of interest; capture text between the header and the next header.
  const heads = ['Local Building', 'Local HVAC', 'State Building Inspector', 'Local Electrical Inspector', 'State Electrical Inspector', 'State Manufactured', 'State Elevator Inspector', 'State HVAC Inspector', 'Plumbing Inspector', 'Boiler Inspector'];
  const idx = [];
  for (const h of heads) {
    // PDF extraction inserts spaces inside words ("L ocal") — match each
    // letter with optional whitespace between characters.
    const flex = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split('').join('\\s*');
    const m = text.match(new RegExp(flex + '\\s*:?', 'i'));
    if (m) idx.push({ h, at: m.index });
  }
  idx.sort((a, b) => a.at - b.at);
  const blocks = {};
  for (let i = 0; i < idx.length; i++) {
    const end = i + 1 < idx.length ? idx[i + 1].at : Math.min(idx[i].at + 1500, text.length);
    blocks[idx[i].h] = text.slice(idx[i].at, end).replace(/\s+/g, ' ').trim();
  }
  return blocks;
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, 'counties.json'), 'utf8'));
  const counties = [...new Set(raw.map((c) => c.replace(/\s*\/.*$/, '').trim()))];
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const out = {};
  let fetched = 0, missing = [];
  for (const county of counties) {
    const file = await fetchPdf(county);
    if (!file) { missing.push(county); continue; }
    fetched++;
    const text = await parsePdf(pdfjs, file);
    if (!text) { missing.push(county); continue; }
    out[county] = { text_len: text.length, blocks: extractBlocks(text), head: text.slice(0, 200).replace(/\s+/g, ' ') };
    await sleep(150);
  }
  fs.writeFileSync(path.join(DIR, 'parsed.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ counties: counties.length, fetched, missing }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
