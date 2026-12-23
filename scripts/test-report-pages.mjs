// How a photo report breaks over its pages: nothing overlaps, runs off the
// paper, is stretched or goes missing. Uses the real font and makes a real PDF.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const { jsPDF } = require('jspdf/dist/jspdf.node.js');
const bundle = path.join(await mkdtemp(path.join(os.tmpdir(), 'report-pages-')), 'pages.mjs');
const { outputFiles } = await build({
  stdin: { resolveDir: path.resolve('src/components/media/reports'), contents: 'export * from "./layout"; export * from "./drawPdf"; export * from "./fontFile"; export { COLORS } from "./layout/flow";' },
  alias: { '@': path.resolve('src') }, bundle: true, write: false, format: 'esm', platform: 'node',
});
await writeFile(bundle, outputFiles[0].text);
const { COLORS, drawPages, fontsOf, layOut, openPdf, withoutHints } = await import(pathToFileURL(bundle).href);
const fontFile = (weight) => new Uint8Array(readFileSync(`node_modules/pdfjs-dist/standard_fonts/LiberationSans-${weight}.ttf`));
const files = { normal: fontFile('Regular'), bold: fontFile('Bold') };
const fonts = fontsOf(openPdf(jsPDF, 'portrait', files));

const LONG = Array.from({ length: 120 }, (_, place) => `word${place} of a long story`).join(' ');
const SHAPES = [[4032, 3024], [3024, 4032], [4000, 1800], [2000, 2000]];
const photos = Object.fromEntries(Array.from({ length: 26 }, (_, place) => {
  const [width, height] = SHAPES[place % 4];
  const id = `photo_${place + 1}`;
  return [id, {
    id, kind: place === 7 ? 'video' : 'photo', duration_seconds: 32, width, height, annotated: place === 1, gps_lat: 39.10123, gps_lng: -84.51234, uploaded_by_name: 'Sam Installer', captured_day: '2026-12-03', captured_time: '14:05', captured_source: 'camera',
    description: place === 4 ? LONG : place % 3 ? `Raceway ${place + 1} above the door` : '', parts: { preview: { width: width / 2, height: height / 2 }, ...(place === 1 ? { edited_preview: { width: 1000, height: 900 } } : {}) },
  }];
}));
const item = (id, kind, title, more = {}) => ({ id, kind, title, required: true, ...more });
const by = { by_name: 'Sam Installer', at: '2026-12-03T19:05:00Z' };
const checklist = {
  title: 'Installation: North building', status: 'open', photos: { shot: ['photo_1', 'photo_2', 'photo_3', 'photo_4', 'photo_5'] }, tasks: { fix1: { text: 'Touch up paint', completed: false, assigned_to: ['Lee'], due_date: '2026-12-30' } },
  answers: { safe: { value: true, ...by }, amps: { value: 4.5, ...by }, wide: { value: { text: `4'-6"`, inches: 54 }, ...by }, tale: { value: LONG, ...by }, perm: { na: true, ...by }, when: { value: '2026-12-04', ...by } },
  definition: { rules: [], sections: [
    { id: 'main', title: 'Mounting', items: [item('safe', 'check', 'The anchors are tight'), item('amps', 'decimal', 'Amp draw', { unit: 'A' }), item('wide', 'measure', 'Width of the raceway'), item('hint', 'note', 'Only for the crew'), item('shot', 'photo', 'The finished sign', { count: 6 }), item('perm', 'check', 'Permit is on site', { na: true })] },
    { id: 'more', title: 'Closing out', items: [item('tale', 'long', 'What happened'), item('when', 'date', 'Inspection date'), item('name', 'text', 'Who signed', { required: false }), item('fix1', 'task', 'Touch up paint'), ...Array.from({ length: 30 }, (_, place) => item(`row${place}`, 'check', `Line ${place + 1} of a long list`))] },
  ] },
};
const parts = {
  job: { client_name: 'Riverside Dental', job_title: 'Channel letters', job_ref: '4051', address: '12 Main St, Cincinnati, OH' }, by: 'Pat Manager',
  company: { name: 'Queen City Signs', address: '1 Shop Rd', phone: '513-555-0100', email: 'hello@shop.test', website: 'shop.test', license: 'Lic. 77', accent: '#4f46e5' },
  photos, checklists: { list1: checklist },
  tasks: [{ task_id: 'one', text: 'Hang the letters', completed: true, assigned_to: ['Sam'], note: 'All lit', reading: 'Amp draw: 4.5 A', photos: [{ id: 'photo_1', role: 'before' }, { id: 'photo_2', role: 'done' }, { id: 'photo_3', role: 'done' }] }],
};
const pick = (from, to) => Object.keys(photos).slice(from, to).map((id) => ({ id, marked: true, caption: '' }));
const LOOK = { orientation: 'portrait', per_page: 2, branding: true, job_info: true, descriptions: true, dates: true, names: true };
const list = (more = {}) => ({ kind: 'checklist', title: '', note: '', checklist_id: 'list1', show: 'all', skip: [], with_photos: true, marked: true, ...more });
const everything = [
  { kind: 'text', title: 'Summary', note: `First line.\n\n${LONG}` },
  { kind: 'photos', title: 'Site photos', note: 'As we found it.', photos: pick(0, 11) },
  { kind: 'compare', title: '', note: '', photos: pick(4, 6) },
  list(), { kind: 'tasks', title: '', note: '', task_ids: ['one'], marked: true },
  { kind: 'photos', title: 'The rest', note: '', photos: pick(11, 26) },
];
const lay = (sections, look = {}, more = {}) => layOut({ report: { title: 'Completion report', look: { ...LOOK, ...look }, sections }, parts, fonts, made: new Date(2026, 11, 23), ...more });
const textOf = (pages) => pages.flat().filter((mark) => mark.kind === 'text').map((mark) => mark.text);
const said = (pages) => textOf(pages).join(' ');
const looks = ['portrait', 'landscape'].flatMap((orientation) => [1, 2, 4, 6].map((per_page) => ({ orientation, per_page })));

const isTouching = (a, b) => a.x < b.x + b.width - 0.3 && b.x < a.x + a.width - 0.3 && a.y < b.y + b.height - 0.3 && b.y < a.y + a.height - 0.3;
const textBox = ({ text, x, y, size, bold }) => ({ text, x, y: y - size * 0.72, width: fonts.measure(text, size, bold), height: size * 0.9 });

function check({ pages, paper: [width, height] }, name) {
  pages.forEach((marks, place) => {
    const at = `${name}, page ${place + 1}`;
    const words = marks.filter((mark) => mark.kind === 'text').map(textBox);
    const frames = marks.filter((mark) => mark.kind === 'box' && mark.fill === COLORS.matte && mark.height > 20);
    for (const mark of [...words, ...marks.filter(({ kind }) => ['box', 'photo', 'logo'].includes(kind))]) {
      assert.ok(mark.x >= 44.5 && mark.x + mark.width <= width - 44.5 && mark.y >= 28 && mark.y + mark.height <= height - 26, `${at}: ${mark.text || mark.kind} is off the page`);
    }
    words.forEach((one, index) => {
      const other = [...words.slice(index + 1), ...frames].find((two) => isTouching(one, two));
      assert.ok(!other, `${at}: "${one.text}" runs into ${other?.text ? `"${other.text}"` : 'a photo'}`);
    });
    frames.forEach((one, index) => assert.ok(!frames.slice(index + 1).some((two) => isTouching(one, two)), `${at}: photos overlap`));
    for (const photo of marks.filter((mark) => mark.kind === 'photo')) {
      const [id, form] = photo.key.split(' ');
      const { width: wide, height: high } = form === 'marked' ? photos[id].parts.edited_preview : photos[id];
      assert.ok(Math.abs(photo.width / photo.height - wide / high) < 0.01, `${at}: ${id} is stretched`);
      assert.ok(photo.width > 60 && photo.height > 40, `${at}: ${id} is too small to read`);
    }
    const body = marks.filter((mark) => mark.kind !== 'line' && (mark.y || 0) > 50 && (mark.y || 0) < height - 45);
    assert.ok(body.length, `${at} is empty`);
    const lowest = body.reduce((low, mark) => (mark.y + (mark.height || 0) > low.y + (low.height || 0) ? mark : low));
    assert.ok(!(lowest.kind === 'text' && lowest.bold && lowest.size >= 11), `${at} ends with a heading: ${lowest.text}`);
  });
}

test('every layout is tidy, and nothing goes missing', () => {
  for (const look of looks) {
    const laid = lay(everything, look);
    const name = `${look.orientation}, ${look.per_page} a page`;
    check(laid, name);
    const words = said(laid.pages);
    for (let place = 0; place < 120; place += 1) assert.ok((words.match(new RegExp(`word${place} `, 'g')) || []).length >= 4, `${name}: word${place} is missing somewhere`);
    for (let place = 1; place <= 26; place += 1) assert.ok(laid.pages.flat().some((mark) => mark.kind === 'photo' && mark.key.startsWith(`photo_${place} `)), `${name}: photo ${place} is missing`);
    assert.ok(words.includes(`Page ${laid.pages.length} of ${laid.pages.length}`));
  }
});

test('a page holds no more photos than were asked for', () => {
  for (const look of looks) {
    const { pages } = lay([{ kind: 'photos', title: '', note: '', photos: pick(0, 26) }], look);
    const counts = pages.map((marks) => marks.filter((mark) => mark.kind === 'photo').length);
    assert.equal(counts.reduce((sum, count) => sum + count, 0), 26);
    assert.ok(Math.max(...counts) <= look.per_page, `${look.per_page} asked, got ${counts}`);
    assert.ok(counts.slice(1, -1).every((count) => count === look.per_page), `${look.orientation}: pages are filled, got ${counts}`);
  }
});

test('what is switched off is not printed, and location never is', () => {
  const all = said(lay(everything).pages);
  for (const word of ['Queen City Signs', 'Riverside Dental', '4051', 'Dec 3, 2026, 2:05 PM', 'Sam Installer', 'Raceway 2', 'Video, 0:32', 'Prepared by', 'Pat Manager', `4'-6"`, '4.5 A', 'Dec 4, 2026']) assert.ok(all.includes(word), `${word} should be there`);
  assert.doesNotMatch(all, /39\.1|84\.5|Only for the crew/);
  const bare = said(lay(everything, { branding: false, job_info: false, descriptions: false, dates: false, names: false }).pages);
  assert.doesNotMatch(bare, /Queen City|Riverside|4051|Dec 3|Sam Installer|Raceway 2|Lee|Pat Manager/);
});

test('text is measured the way it is printed', () => {
  const doc = openPdf(jsPDF, 'portrait', files);
  for (const [style, bold] of [['normal', false], ['bold', true]]) {
    doc.setFont('Report', style).setFontSize(11);
    assert.ok(Math.abs(doc.getTextWidth(`Raceway 4'-6" × 2½`) - fonts.measure(`Raceway 4'-6" × 2½`, 11, bold)) < 0.5, style);
  }
});

test('a checklist export shows only the chosen items and sections', () => {
  const shows = (more) => said(lay([list(more)]).pages);
  const all = shows();
  for (const line of ['Not finished yet', 'of 37 required items done', 'Not checked', 'Not answered, optional', "Doesn't apply", '5 of 6 photos', 'Not done yet', 'Due Dec 30, 2026']) assert.ok(all.includes(line), `${line} should be there`);
  assert.match(shows({ show: 'done' }), /anchors.*What happened/);
  assert.doesNotMatch(shows({ show: 'done' }), /finished sign|Touch up|Line 1 /);
  assert.match(shows({ show: 'open' }), /finished sign.*Touch up.*Line 30 /);
  assert.doesNotMatch(shows({ show: 'open' }), /anchors|What happened|Permit/);
  assert.doesNotMatch(shows({ skip: ['more'] }), /Closing out|What happened/);
  assert.equal(lay([list({ with_photos: false })]).pictures.size, 0);
  const done = { ...parts, checklists: { list1: { ...checklist, status: 'done', finished_at: by.at, finished_by_name: 'Sam', definition: { rules: [], sections: [{ id: 'main', title: '', items: [item('safe', 'check', 'Anchors')] }] } } } };
  const text = said(lay([list({ show: 'open' })], {}, { parts: done }).pages);
  assert.match(text, /Finished by Sam on Dec 3, 2026.*1 of 1 required item done, 100%.*Everything on this checklist is done\./);
});

test('parts whose photos, checklist or tasks are gone leave no trace', () => {
  const { pages } = lay([list({ checklist_id: 'gone' }), { kind: 'tasks', task_ids: ['gone'] }, { kind: 'compare', photos: [{ id: 'gone' }] }, { kind: 'photos', photos: [{ id: 'gone' }], title: '', note: '' }, { kind: 'text' }]);
  assert.equal(pages.length, 1);
  assert.doesNotMatch(said(pages), /Tasks|Before and after/);
});

test('letters the font lacks lose their accent, and emoji are left out', () => {
  const { pages } = lay([{ kind: 'text', title: 'Nguyễn’s café 👍🏽 ½" → Łódź', note: `${'https://example.test/'.repeat(12)}\tend` }]);
  const text = said(pages);
  assert.ok(text.includes('Nguyên’s café ½" → Łódź') || text.includes('Nguyen’s café ½" → Łódź'), text);
  assert.ok(text.includes('end'));
});

test('taking the hints out of the font leaves every letter its shape', () => {
  const lettersOf = (bytes) => {
    const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length);
    const tables = Object.fromEntries(Array.from({ length: view.readUInt16BE(4) }, (_, place) => [view.toString('latin1', 12 + place * 16, 16 + place * 16), view.readUInt32BE(20 + place * 16)]));
    const long = view.readInt16BE(tables.head + 50) === 1;
    const start = (letter) => tables.glyf + (long ? view.readUInt32BE(tables.loca + letter * 4) : view.readUInt16BE(tables.loca + letter * 2) * 2);
    return Array.from({ length: view.readUInt16BE(tables.maxp + 4) }, (_, letter) => {
      const glyph = view.subarray(start(letter), start(letter + 1));
      if (!glyph.length) return null;
      const outlines = glyph.readInt16BE(0);
      if (outlines < 0) return { head: glyph.toString('hex', 0, 10), parts: glyph.toString('hex', 12, 14) };
      const at = 10 + outlines * 2;
      const hints = glyph.readUInt16BE(at);
      return { head: glyph.toString('hex', 0, at), hints, points: glyph.toString('hex', at + 2 + hints) };
    });
  };
  for (const file of Object.values(files)) {
    const [before, after] = [lettersOf(file), lettersOf(withoutHints(file))];
    assert.ok(before.some((letter) => letter?.hints > 0) && before.some((letter) => letter?.parts), 'the font has hints, and letters made of others');
    before.forEach((letter, place) => {
      const now = after[place];
      if (!letter || letter.parts) return assert.deepEqual(now, letter);
      assert.deepEqual([now.head, now.hints], [letter.head, 0]);
      return assert.ok(now.points.startsWith(letter.points), `letter ${place} changed`);
    });
  }
});

test('the PDF opens, keeps its text, and holds each photo once', async () => {
  const jpeg = new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));
  const doc = openPdf(jsPDF, 'portrait', files);
  const { pages, pictures } = layOut({ report: { title: 'Completion report', look: LOOK, sections: everything }, parts, fonts: fontsOf(doc) });
  const held = new Map([...pictures.keys()].slice(1).map((key) => [key, { bytes: jpeg, width: 1, height: 1 }]));
  drawPages(doc, pages, { photos: held, title: 'Completion report', author: 'Queen City Signs' });
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  assert.equal(Buffer.from(bytes).toString('latin1').match(/\/Subtype \/Image/g).length, held.size);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: bytes, useSystemFonts: false, verbosity: 0 }).promise;
  assert.equal(pdf.numPages, pages.length);
  const read = (await (await pdf.getPage(1)).getTextContent()).items.map(({ str }) => str).join(' ');
  for (const words of ['Completion report', 'Riverside Dental', 'Queen City Signs', `Page 1 of ${pages.length}`]) assert.ok(read.includes(words), `${words} can be read back`);
});