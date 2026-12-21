// Convert silent write-path catches into logging catches at the exact
// violation sites the audit reports. Silence -> observability: return values
// unchanged, failures visible in function logs. Only exact `.catch(() => null)`
// occurrences at the violation line are transformed; anything else is flagged
// for manual review.
import { readFileSync, writeFileSync } from 'node:fs';

const auditLog = readFileSync('.audit-work/ws-audit.txt', 'utf8').replace(/\r/g, '');
const sites = [];
for (const line of auditLog.split('\n')) {
  const m = line.match(/^\s+(base44\/\S+?):(\d+)\s+VIOLATION\s+action=(\S+)/);
  if (m) sites.push({ file: m[1], line: parseInt(m[2], 10), action: m[3] });
}
console.log('sites parsed:', sites.length);

const byFile = new Map();
for (const s of sites) {
  if (!byFile.has(s.file)) byFile.set(s.file, []);
  byFile.get(s.file).push(s);
}

const manual = [];
let fixed = 0;
for (const [file, list] of byFile) {
  const src = readFileSync(file, 'utf8');
  const lines = src.split('\n');
  let touched = false;
  for (const site of list) {
    const text = lines[site.line - 1] ?? '';
    // Spacing variants of the silent constant-result catch.
    const needleRe = /\.catch\(\s*\(\s*\)\s*=>\s*(null|false|\[\]|\{\s*\})\s*\)/;
    const m = text.match(needleRe);
    if (!m) { manual.push(`${file}:${site.line} no exact const-catch on line: ${text.trim().slice(0, 80)}`); continue; }
    const needle = m[0];
    const first = m.index;
    if (text.slice(first + needle.length).match(needleRe)) { manual.push(`${file}:${site.line} multiple catches on one line`); continue; }
    const fnbase = file.replace(/^base44\//, '').replace(/\..*$/, '').replace(/\//g, ':');
    const tag = `${fnbase}/${site.action}`.replace(/[^\w:/().-]/g, '?').slice(0, 100);
    const ret = m[1];
    const replacement = `.catch((err) => { console.warn('${tag} write-path failure:', err); return ${ret}; })`;
    lines[site.line - 1] = text.slice(0, first) + replacement + text.slice(first + needle.length);
    touched = true;
    fixed++;
  }
  if (touched) writeFileSync(file, lines.join('\n'));
}
console.log('fixed:', fixed, 'manual:', manual.length);
for (const m of manual.slice(0, 20)) console.log('MANUAL', m);
