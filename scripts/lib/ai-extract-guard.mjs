// Hard guard on every SWE extraction answer — code checks only, the model is
// never trusted. Accept a role answer only if:
//   · source_url is one of the unit's pages
//   · whitespace/case-normalized quote is a substring of that page's FULL
//     fetched text (not just the trimmed keyword window sent to the model)
//   · quote is 20–400 chars and contains a role keyword
//   · office name is not a non-permitting body under the cleaner's list
// Everything else is discarded and counted by reason.
import { extractionQuoteRank, quoteShapeScore } from './evidence-shape.mjs';
import { cleanOfficeName, isExtractionProvider, isNonPermitOfficeName } from './office-name-clean.mjs';

// Whitespace/case folding plus punctuation canon: government pages are full
// of curly quotes, em/en dashes and single-char ellipses, while the model
// tends to answer with straight ASCII punctuation. Without the fold a quote
// that IS verbatim on the page fails the substring check over a quote mark.
const norm = (s) => String(s || '')
  .replace(/[‘’‚‛]/g, "'")
  .replace(/[“”„‟]/g, '"')
  .replace(/[‐‑‒–—―]/g, '-')
  .replace(/…/g, '...')
  .toLowerCase().replace(/\s+/g, ' ').trim();

// Url comparison for the in-unit check. The model is handed the exact page
// list, but real answers come back with protocol/case/trailing-slash drift
// (https↔http, host case, `…/page` vs `…/page/`). Those are unambiguously the
// same fetched resource, and the verbatim check still runs against that
// page's full text — hallucinated or cross-page urls still fail because they
// match nothing here. Host is lowercased (DNS is case-insensitive); the path
// keeps its case because servers may be case-sensitive.
const normUrl = (raw) => {
  try {
    const u = new URL(String(raw || '').trim());
    return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch { return String(raw || '').trim().replace(/\/+$/, ''); }
};

const ROLE_KEYWORDS = /permit|zoning|building|sign|inspection|electric|right.?of.?way|road|street|public works|historic|planning|license|licence|code|landmark|architectural|plat|subdivis|variance|encroach|fee/i;

export function validateExtractAnswer(unit, answer) {
  if (!answer || typeof answer !== 'object') return { ok: false, reason: 'no_answer' };
  const quote = typeof answer.quote === 'string' ? answer.quote.trim() : '';
  const src = typeof answer.source_url === 'string' ? answer.source_url.trim() : '';
  const office = typeof answer.office_name === 'string' ? answer.office_name.trim() : '';
  const pages = unit?.pages || [];
  const page = pages.find((p) => String(p.url).trim() === src)
    || pages.find((p) => normUrl(p.url) === normUrl(src));
  if (!page) return { ok: false, reason: 'url_not_in_unit' };
  if (!quote) return { ok: false, reason: 'no_quote' };
  if (quote.length < 20) return { ok: false, reason: 'quote_too_short' };
  if (quote.length > 400) return { ok: false, reason: 'quote_too_long' };
  if (!ROLE_KEYWORDS.test(quote)) return { ok: false, reason: 'quote_no_role_keyword' };
  // Full fetched text wins over the trimmed window — a paraphrase, or a quote
  // stitched from another page, never verifies.
  const hay = norm(page.full_text || page.text);
  if (!hay || !hay.includes(norm(quote))) return { ok: false, reason: 'quote_not_verbatim' };
  if (office && isNonPermitOfficeName(office)) return { ok: false, reason: 'non_permit_office' };
  if (!isExtractionProvider(office, unit?.jurisdiction)) return { ok: false, reason: 'no_institutional_provider' };
  if (!(` ${norm(quote).replace(/[^a-z0-9&]+/g, ' ').trim()} `).includes(` ${norm(office).replace(/[^a-z0-9&]+/g, ' ').trim()} `)) {
    return { ok: false, reason: 'provider_not_in_quote' };
  }
  if (!extractionQuoteRank(quote, unit?.jurisdiction)) return { ok: false, reason: 'quote_no_responsibility' };
  return { ok: true };
}

// Pick the best proved quote per role/provider without dropping evidence for
// a different provider of the same role.
export function scoreAnswers(meta, answers) {
  const best = new Map(), rejected = [];
  const wanted = new Set((meta?.offices || []).flatMap((o) => o.roles_missing || []));
  for (const a of answers || []) {
    if (a == null) continue;
    const role = typeof a.role === 'string' ? a.role.trim() : '';
    if (!role || (wanted.size && !wanted.has(role))) { rejected.push({ reason: 'role_not_requested' }); continue; }
    const v = validateExtractAnswer(meta, a);
    if (!v.ok) { rejected.push({ reason: v.reason }); continue; }
    const answer = { ...a, role, quote: a.quote.trim(), office_name: cleanOfficeName(a.office_name).clean, source_url: a.source_url.trim() };
    const key = `${role}|${norm(answer.office_name)}`;
    const rank = extractionQuoteRank(answer.quote, meta?.jurisdiction);
    const shape = quoteShapeScore(answer.quote);
    const prev = best.get(key);
    if (!prev || rank > prev.rank || (rank === prev.rank && shape > prev.shape)) best.set(key, { answer, rank, shape });
  }
  return { accepted: [...best.values()].map(({ answer }) => answer), rejected };
}

// Build the keyword-window page view sent to the model: every window is a
// slice of the real page text around a role/permit keyword, so verbatim is
// always possible — the guard can always re-check against full_text.
const WINDOW_RE = /permit|zoning|building|sign|inspection|electric|right.?of.?way|road depart|public works|historic|landmark|architectural|planning|license|licence|application|ordinance|fee|variance|plat|subdivis|encroach/gi;
export function keywordWindows(text, maxChars = 12000) {
  const src = String(text || '');
  if (maxChars < 1 || !src) return '';
  const width = Math.min(maxChars, 600), stride = Math.max(1, Math.floor(width / 2));
  const windows = [];
  for (let start = 0; start < src.length; start += stride) {
    const end = Math.min(src.length, start + width);
    const block = src.slice(start, end);
    WINDOW_RE.lastIndex = 0;
    if (WINDOW_RE.test(block)) {
      const score = Math.max(...block.split(/\n|(?<=[.!?]) +(?=[A-Z])/).map((q) =>
        extractionQuoteRank(q) * 20 + quoteShapeScore(q)));
      windows.push({ start, end, score });
    }
    if (end === src.length) break;
  }
  const separator = '\n\u2026\n';
  let selected = [];
  for (const w of windows.sort((a, b) => b.score - a.score || a.start - b.start)) {
    if (selected.some((r) => r.start <= w.start && r.end >= w.end)) continue;
    const next = [];
    for (const r of [...selected, w].sort((a, b) => a.start - b.start)) {
      const prev = next.at(-1);
      if (prev && r.start <= prev.end) prev.end = Math.max(prev.end, r.end);
      else next.push({ ...r });
    }
    if (next.reduce((n, r) => n + r.end - r.start, (next.length - 1) * separator.length) <= maxChars) selected = next;
  }
  return selected.map((r) => src.slice(r.start, r.end)).join(separator);
}
