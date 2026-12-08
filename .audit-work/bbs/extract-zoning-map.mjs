#!/usr/bin/env node
// Extract per-township zoning status from the OTA/OSU "Township Zoning in Ohio"
// PDF map: classify each township label by the fill pixels around it, then
// disambiguate same-name townships by fitting label positions to Census
// county-subdivision centroids.
import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas, loadImage } from 'canvas';

const PDF = '.audit-work/bbs/ohio-townships-zoning.pdf';
const PNG = '.audit-work/bbs/zoning-map.png';
const OUT = '.audit-work/bbs/oh-township-zoning.json';
const GAZ = '.audit-work/bbs/gaz-cousubs-oh.txt';
const COUNTIES_GAZ = '.audit-work/bbs/gaz-counties-oh.txt';
const SCALE = 2;

const doc = await getDocument({ data: new Uint8Array(fs.readFileSync(PDF)), useSystemFonts: false, disableFontFace: true }).promise;
const page = await doc.getPage(1);
const vp = page.getViewport({ scale: SCALE });

let img;
if (fs.existsSync(PNG)) img = await loadImage(PNG);
else {
  const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height));
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  fs.writeFileSync(PNG, canvas.toBuffer('image/png'));
  img = canvas;
}
const cc = createCanvas(img.width, img.height);
const cx = cc.getContext('2d');
cx.drawImage(img, 0, 0);
const pixels = cx.getImageData(0, 0, img.width, img.height).data;
const pxAt = (x, y) => {
  const i = (y * img.width + x) * 4;
  return [pixels[i], pixels[i + 1], pixels[i + 2]];
};

// --- gazetteer ---
const countyNames = {};
for (const l of fs.readFileSync(COUNTIES_GAZ, 'utf8').split('\n').slice(1)) {
  const c = l.split('\t');
  if (c[1]) countyNames[c[1].trim()] = c[3].replace(/\s+County$/, '').trim();
}
const subs = [];
for (const l of fs.readFileSync(GAZ, 'utf8').split('\n').slice(1)) {
  const c = l.split('\t');
  if (c.length < 11 || !/ township$/i.test(c[3] || '')) continue;
  subs.push({
    geoid: c[1], name: c[3].replace(/\s+township$/i, '').toUpperCase().replace(/[^A-Z'\- ]/g, ''),
    countyGeoid: c[1].slice(0, 5), county: countyNames[c[1].slice(0, 5)] || c[1].slice(0, 5),
    lat: +c[9], lon: +c[10],
  });
}
const byName = new Map();
for (const s of subs) { if (!byName.has(s.name)) byName.set(s.name, []); byName.get(s.name).push(s); }

// --- text items ---
const tc = await page.getTextContent();
const labels = [];
for (const it of tc.items) {
  const str = String(it.str || '').replace(/\s+/g, ' ').trim();
  const norm = str.replace(/[^A-Za-z'\-]/g, '').toUpperCase();
  if (norm.length < 3) continue;
  const x = it.transform[4], y = it.transform[5];
  const w = it.width || str.length * 8, h = it.height || 10;
  labels.push({ text: str, norm, x, y, w, h });
}
// County labels render at ~3x the township font height — drop them so county
// names that collide with township names (WAYNE, MADISON, ...) are not matched.
const townshipLabels = labels.filter((l) => byName.has(l.norm) && l.h < 8);
console.log('labels', labels.length, 'township-matched', townshipLabels.length, 'unique names', new Set(townshipLabels.map((l) => l.norm)).size);

// --- classify pixels around each label ---
// PDF user space: y up, origin bottom-left. Pixels: px=x*SCALE, py=H-y*SCALE.
function classify(l) {
  const x0 = Math.max(0, Math.floor((l.x - 50) * SCALE));
  const x1 = Math.min(img.width - 1, Math.ceil((l.x + l.w + 50) * SCALE));
  const yTop = Math.max(0, Math.floor((img.height - (l.y + l.h + 35) * SCALE)));
  const yBot = Math.min(img.height - 1, Math.ceil((img.height - (l.y - 35) * SCALE)));
  let solid = 0, white = 0, red = 0, dark = 0, mid = 0, n = 0;
  for (let y = yTop; y <= yBot; y += 2) for (let x = x0; x <= x1; x += 2) {
    const [r, g, b] = pxAt(x, y); n++;
    if (r > 160 && r - g > 45 && r - b > 40) red++;
    else if (r >= 205 && r <= 225 && g >= 208 && g <= 224 && b >= 210 && b <= 228) solid++;
    else if (r > 240 && g > 240 && b > 240) white++;
    else if (r < 140) dark++;
    else mid++;
  }
  const frac = (v) => v / n;
  let status = 'unknown';
  if (frac(red) > 0.03) status = 'partial';
  else if (frac(solid) > 0.55) status = 'township_zoning';
  else if (frac(solid) > 0.12) status = 'county_zoning';
  else if (frac(white) > 0.80) status = 'no_zoning';
  return { status, fracSolid: +frac(solid).toFixed(3), fracWhite: +frac(white).toFixed(3), fracRed: +frac(red).toFixed(3), fracMid: +frac(mid).toFixed(3) };
}
for (const l of townshipLabels) Object.assign(l, classify(l));

// --- geo fit from unique-name anchors ---
const countySet = new Set(Object.values(countyNames).map((c) => c.toUpperCase().replace(/[^A-Z'\- ]/g, '')));
const anchors = townshipLabels.filter((l) => (byName.get(l.norm) || []).length === 1 && !countySet.has(l.norm))
  .map((l) => ({ l, s: byName.get(l.norm)[0] }));
// least squares page(x,y) -> (lon,lat): lon = a*x+b*y+c, lat = d*x+e*y+f
function fit(anchors) {
  const n = anchors.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, slon = 0, slat = 0, sxlon = 0, sylon = 0, sxlat = 0, sylat = 0;
  for (const { l, s } of anchors) {
    const x = l.x + l.w / 2, y = l.y;
    sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y;
    slon += s.lon; slat += s.lat; sxlon += x * s.lon; sylon += y * s.lon; sxlat += x * s.lat; sylat += y * s.lat;
  }
  const det = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]];
  const D = det(...A.flat());
  const sol = (v) => [det(v[0], A[0][1], A[0][2], v[1], A[1][1], A[1][2], v[2], A[2][1], A[2][2]) / D,
    det(A[0][0], v[0], A[0][2], A[1][0], v[1], A[1][2], A[2][0], v[2], A[2][2]) / D,
    det(A[0][0], A[0][1], v[0], A[1][0], A[1][1], v[1], A[2][0], A[2][1], v[2]) / D];
  const [a, b, c2] = sol([sxlon, sylon, slon]);
  const [d, e, f] = sol([sxlat, sylat, slat]);
  return { lon: (x, y) => a * x + b * y + c2, lat: (x, y) => d * x + e * y + f };
}
const t = fit(anchors);
let worst = 0;
for (const { l, s } of anchors) {
  const err = Math.hypot(t.lon(l.x + l.w / 2, l.y) - s.lon, t.lat(l.x + l.w / 2, l.y) - s.lat) * 69;
  if (err > worst) worst = err;
}
console.log('anchors', anchors.length, 'worst anchor error (mi)', worst.toFixed(1));

// --- assign each label ---
const results = [];
for (const l of townshipLabels) {
  const cands = byName.get(l.norm);
  let s, margin = null, dist = 0;
  if (cands.length === 1) { s = cands[0]; }
  else {
    const glon = t.lon(l.x + l.w / 2, l.y), glat = t.lat(l.x + l.w / 2, l.y);
    const ranked = cands.map((c) => ({ c, d: Math.hypot(c.lon - glon, c.lat - glat) * 69 })).sort((a, b) => a.d - b.d);
    s = ranked[0].c; dist = ranked[0].d; margin = ranked[1].d - ranked[0].d;
  }
  results.push({ name: l.norm, county: s.county, geoid: s.geoid, status: l.status, fracSolid: l.fracSolid, fracWhite: l.fracWhite, fracRed: l.fracRed, fracMid: l.fracMid, ambiguous: cands.length > 1, geo_dist_mi: +dist.toFixed(1), geo_margin_mi: margin === null ? null : +margin.toFixed(1), label_x: +l.x.toFixed(1), label_y: +l.y.toFixed(1) });
}

const byStatus = {};
for (const r of results) byStatus[r.status] = (byStatus[r.status] || 0) + 1;
console.log('status counts', byStatus);
const missing = subs.filter((s) => !townshipLabels.some((l) => l.norm === s.name && results.find((r) => r.geoid === s.geoid)));
console.log('subdivisions with no label', missing.length, missing.slice(0, 15).map((s) => `${s.name}/${s.county}`));
fs.writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), source: 'OTA/OSU Township Zoning in Ohio map (2024)', results }, null, 1));
console.log('wrote', OUT, results.length);
