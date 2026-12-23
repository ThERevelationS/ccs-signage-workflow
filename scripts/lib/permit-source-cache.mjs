import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import { paceHost } from './host-pace.mjs';
import { sameSite, sourcePageIdentityVerdict, stripHtml, UA } from './office-research.mjs';
import { pdfText, PDF_MAX_BYTES } from './pdf-extract.mjs';
import { coverageDir, fingerprint, saveAtomic } from './permit-evidence-history.mjs';
import { classifyDocument } from './permit-readiness.mjs';

const valid = (url, host) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && !u.port && !u.username && !u.password && sameSite(url, host);
  } catch { return false; }
};

// Cache bytes by URL, never by office: two townships can share a county site
// without sharing jurisdiction decisions. Recheck identity on every crawl.
export function sourceCache(site, { root = coverageDir, request = fetch, pace = paceHost, now = Date.now } = {}) {
  const host = new URL(site).host;
  const stats = { requests: 0, reused: 0, bytes: 0 };
  const pending = new Map();
  const dir = `${root}/sources`;
  mkdirSync(dir, { recursive: true });
  async function get(url, timeout) {
    if (!valid(url, host)) return null;
    const file = `${dir}/${fingerprint(url)}.gz`;
    let old;
    try { old = JSON.parse(gunzipSync(readFileSync(file))); } catch {}
    if (old && now() - old.at < 86400000) { stats.reused++; return old; }
    let current = url;
    const headers = { ...UA };
    if (old?.etag) headers['If-None-Match'] = old.etag;
    if (old?.modified) headers['If-Modified-Since'] = old.modified;
    for (let i = 0; i < 4 && valid(current, host); i++) {
      await pace(current, 1000);
      stats.requests++;
      const res = await request(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
      if (res.status === 304 && old && current === old.url) {
        stats.reused++;
        old.at = now();
        saveAtomic(file, gzipSync(JSON.stringify(old)));
        return old;
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        await res.body?.cancel();
        current = new URL(res.headers.get('location'), current).href;
        continue;
      }
      if (!res.ok || !res.body) return null;
      const chunks = [];
      let length = 0;
      for await (const chunk of res.body) {
        length += chunk.length;
        if (length > PDF_MAX_BYTES) return null;
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      stats.bytes += length;
      const pdf = bytes.subarray(0, 5).toString() === '%PDF-';
      if (!pdf && !/html|text|xml/i.test(res.headers.get('content-type') || '')) return null;
      const result = { url: current, at: now(), etag: res.headers.get('etag'), modified: res.headers.get('last-modified'),
        ...(pdf ? { pdf: bytes.toString('base64') } : { html: bytes.toString() }) };
      saveAtomic(file, gzipSync(JSON.stringify(result)));
      return result;
    }
    return null;
  }
  const read = (url, timeout = 15000) => {
    if (!pending.has(url)) pending.set(url, get(url, timeout).catch(() => null));
    return pending.get(url);
  };
  const load = async (url, timeout) => {
    const page = await read(url, timeout);
    return page?.html ? page : null;
  };
  async function collect(row, pages) {
    const documents = new Map(), extra = [];
    for (const p of pages) {
      for (const link of p.links || []) {
        const doc = classifyDocument(link, row.role, p.title);
        if (!doc || documents.has(doc.url)) continue;
        documents.set(doc.url, { ...doc, source: p.url, discovered: p.at, status: 'Link only' });
        if (documents.size >= 12) break;
      }
      if (documents.size >= 12) break;
    }
    const folder = `${root}/documents`;
    mkdirSync(folder, { recursive: true });
    const candidates = [...documents.values()].filter(d => valid(d.url, host) && d.kind !== 'Portal')
      .sort((a,b) => Number(/\.pdf\b/i.test(b.url)) - Number(/\.pdf\b/i.test(a.url))).slice(0, 3);
    for (const doc of candidates) {
      const data = await read(doc.url);
      if (!data) { doc.status = 'Unable to retrieve'; continue; }
      const hash = fingerprint(data.pdf || data.html);
      const file = `${folder}/${hash}.${data.pdf ? 'pdf' : 'html.gz'}`;
      if (!existsSync(file)) saveAtomic(file, data.pdf ? Buffer.from(data.pdf, 'base64') : gzipSync(data.html));
      const txt = `${folder}/${hash}.lines.txt`;
      let text = '';
      if (existsSync(txt)) text = readFileSync(txt, 'utf8');
      else {
        text = data.pdf ? (await pdfText(pathToFileURL(resolve(file)).href, { maxPages: doc.kind === 'Ordinance' ? 40 : 12, preserveLines: true }).catch(() => null))?.text || '' : stripHtml(data.html);
        if (text) saveAtomic(txt, text);
      }
      if (text && sourcePageIdentityVerdict(data.html || text, { name: row.jurisdiction, state: row.state, county: row.county }, { brandingOnly: true }) === 'mismatch') {
        doc.status = 'Identity mismatch; review';
        continue;
      }
      Object.assign(doc, { hash, at: data.at, format: data.pdf ? 'pdf' : 'html', status: text ? 'Saved' : 'Saved; manual review',
        revision: text.match(/\b(?:rev(?:ised|ision)?\.?|effective|updated)\s*[:.-]?\s*(?:[a-z]{3,9}\s+)?\d{1,4}(?:[ /,.-]+\d{1,4}){0,2}/i)?.[0] || data.modified || '' });
      if (text && doc.role === row.role) extra.push({ url: data.url, title: doc.title, text, at: data.at,
        documentRole: doc.role, kind: doc.kind, revision: doc.revision, pdf: Boolean(data.pdf) });
    }
    return { documents: [...documents.values()], extra };
  }
  return { load, collect, stats };
}
