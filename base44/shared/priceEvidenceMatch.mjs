// priceEvidenceMatch — WS-X X2-07 pure vendor-page evidence matching.
// Zero imports, zero I/O, safe for Node tests, the Base44 functions runtime,
// and fixture-based verification. This module never fetches a URL and never
// executes page JavaScript; it only turns already-fetched HTML into text and
// checks the quoted evidence plus the expected unit-cost token.

export const PRICE_EVIDENCE_MATCH_VERSION = 'price-evidence-match-2';
export const QUOTE_OVERLAP_THRESHOLD = 0.9;
export const SHORT_QUOTE_TOKEN_EXACT_COUNT = 5;

// Price forms intentionally covered:
//   $1,234.56 | USD $1,234.56 | USD 1234.56 | 1,234.56 | 1234.56 | $1234
// Bare integers without a currency marker are not extracted: they are too
// often dimensions, quantities, model numbers, or years. Bare decimals and
// comma-grouped integers are extracted because those are the format variants
// called out by the evidence contract.
const PRICE_TOKEN_PATTERN = /(?<![\w.,])(?:[-+]\s*)?(?:(?:\busd\s*)?\$\s*|\busd\s+)(?:[-+]\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?(?![\w,]|\.\d)|(?<![\w$.,+-])(?:[-+]\s*)?(?:\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{1,2})(?![\w,]|\.\d)/gi;

const NAMED_HTML_ENTITIES = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  times: 'x',
});

function decodeHtmlEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (whole, entity) => {
    const key = String(entity || '').toLowerCase();
    if (key.startsWith('#x')) {
      const code = Number.parseInt(key.slice(2), 16);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    if (key.startsWith('#')) {
      const code = Number.parseInt(key.slice(1), 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, key)
      ? NAMED_HTML_ENTITIES[key]
      : whole;
  });
}

// Crude-but-deliberate HTML text extraction. Script/style bodies are removed
// wholesale, comments are dropped, every remaining tag becomes whitespace,
// and common entities are decoded. This is not a browser and never evaluates
// or follows anything in the page.
export function stripHtmlToText(html) {
  return decodeHtmlEntities(
    String(html ?? '')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\b[^>]*>|$)/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  );
}

// Normalize whitespace and typography without changing digits. NFKC handles
// compatibility characters/full-width digits; curly quotes/dashes and the
// common non-breaking space forms are folded before whitespace collapse.
export function normalizeEvidenceText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function priceTokenToCents(token) {
  if (String(token).includes('-')) return null;
  const cleaned = String(token ?? '').replace(/[^\d.]/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER / 100) return null;
  return Math.round(amount * 100);
}

// Extract every recognizable price token. The return includes token text,
// cents, and character index so tests and diagnostics can inspect exactly
// what matched without re-running the regex.
export function extractPriceTokens(text) {
  const source = normalizeEvidenceText(text);
  const pattern = new RegExp(PRICE_TOKEN_PATTERN.source, 'gi');
  const tokens = [];
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const cents = priceTokenToCents(match[0]);
    if (cents !== null) tokens.push({ token: match[0], cents, index: match.index });
    if (match[0] === '') pattern.lastIndex += 1; // defensive; the pattern cannot currently match empty
  }
  return tokens;
}

// Currency-format normalization used only for quoted-text comparison. A
// price-like token is replaced by a canonical cents token, so "$1,234.56"
// and "1234.56" compare equal while different amounts remain different.
function normalizeCurrencyFormatsInText(value) {
  return String(value ?? '').replace(PRICE_TOKEN_PATTERN, (token) => {
    const cents = priceTokenToCents(token);
    return cents === null ? token : ` pricecur${cents} `;
  });
}

export function normalizeEvidenceTextWithPrices(value) {
  return normalizeEvidenceText(normalizeCurrencyFormatsInText(value));
}

export function tokenizeEvidenceText(value, { normalizePrices = true } = {}) {
  const normalized = normalizePrices ? normalizeEvidenceTextWithPrices(value) : normalizeEvidenceText(value);
  return normalized.match(/[\p{L}\p{N}]+/gu) || [];
}

// Sliding-window multiset overlap. The window is slightly larger than the
// quote so small vendor-template insertions do not defeat matching, while a
// handful of shared words scattered across a large page cannot count as the
// quote. Duplicate tokens are handled with per-token counts.
export function bestLocalTokenOverlap(pageTokens, quoteTokens) {
  const page = Array.isArray(pageTokens) ? pageTokens.map((v) => String(v)) : [];
  const quote = Array.isArray(quoteTokens) ? quoteTokens.map((v) => String(v)) : [];
  if (!page.length || !quote.length) {
    return { overlap: 0, ratio: 0, window_size: quote.length, quote_tokens: quote.length };
  }

  const needed = new Map();
  for (const token of quote) needed.set(token, (needed.get(token) || 0) + 1);

  const slack = Math.max(1, Math.ceil(quote.length * 0.1));
  const windowSize = quote.length + slack;
  const inWindow = new Map();
  let overlap = 0;
  let best = 0;

  const add = (token) => {
    const need = needed.get(token) || 0;
    const before = inWindow.get(token) || 0;
    const after = before + 1;
    inWindow.set(token, after);
    if (need > 0 && before < need) overlap += 1;
  };
  const remove = (token) => {
    const need = needed.get(token) || 0;
    const before = inWindow.get(token) || 0;
    if (before <= 0) return;
    if (need > 0 && before <= need) overlap -= 1;
    if (before === 1) inWindow.delete(token);
    else inWindow.set(token, before - 1);
  };

  for (let index = 0; index < page.length; index += 1) {
    add(page[index]);
    if (index >= windowSize) remove(page[index - windowSize]);
    if (overlap > best) best = overlap;
  }

  return {
    overlap: best,
    ratio: best / quote.length,
    window_size: windowSize,
    quote_tokens: quote.length,
  };
}

// Quoted-text match: first exact normalized containment (including canonical
// price formats), then exact punctuation-insensitive token-stream containment,
// then conservative high-overlap. Quotes shorter than five tokens must overlap
// completely; longer quotes require QUOTE_OVERLAP_THRESHOLD.
export function quotedTextMatch(pageText, quotedText) {
  const normalizedPage = normalizeEvidenceTextWithPrices(pageText);
  const normalizedQuote = normalizeEvidenceTextWithPrices(quotedText);
  if (!normalizedQuote) {
    return { match: false, method: 'empty_quote', overlap_ratio: 0, quote_tokens: 0 };
  }
  if (normalizedPage.includes(normalizedQuote)) {
    return { match: true, method: 'exact_normalized', overlap_ratio: 1, quote_tokens: tokenizeEvidenceText(quotedText).length };
  }

  const pageTokens = tokenizeEvidenceText(pageText);
  const quoteTokens = tokenizeEvidenceText(quotedText);
  if (!quoteTokens.length) {
    return { match: false, method: 'empty_quote', overlap_ratio: 0, quote_tokens: 0 };
  }
  const tokenStreamPage = ` ${pageTokens.join(' ')} `;
  const tokenStreamQuote = ` ${quoteTokens.join(' ')} `;
  if (tokenStreamPage.includes(tokenStreamQuote)) {
    return { match: true, method: 'exact_token_stream', overlap_ratio: 1, quote_tokens: quoteTokens.length };
  }

  const overlap = bestLocalTokenOverlap(pageTokens, quoteTokens);
  const requiredRatio = quoteTokens.length < SHORT_QUOTE_TOKEN_EXACT_COUNT ? 1 : QUOTE_OVERLAP_THRESHOLD;
  return {
    match: overlap.ratio >= requiredRatio,
    method: overlap.ratio >= requiredRatio ? 'token_overlap' : 'not_found',
    overlap_ratio: overlap.ratio,
    overlap_tokens: overlap.overlap,
    window_size: overlap.window_size,
    quote_tokens: quoteTokens.length,
  };
}

export function findMatchingPriceToken(text, unitCostCents, { toleranceCents = 0 } = {}) {
  if (!Number.isSafeInteger(unitCostCents) || unitCostCents < 0) {
    throw new TypeError('unitCostCents must be a non-negative integer number of cents.');
  }
  if (!Number.isSafeInteger(toleranceCents) || toleranceCents < 0) {
    throw new TypeError('toleranceCents must be a non-negative integer number of cents.');
  }
  const tokens = extractPriceTokens(text);
  const matched = tokens.filter((token) => Math.abs(token.cents - unitCostCents) <= toleranceCents);
  return {
    match: matched.length > 0,
    unit_cost_cents: unitCostCents,
    tolerance_cents: toleranceCents,
    token_count: tokens.length,
    matched_tokens: matched.slice(0, 10),
  };
}

// Fixture/content assessment used by the server verifier after it has safely
// fetched HTML. Anything less than both quote and price is a mismatch; the
// transport layer owns the separate unreachable status.
export function verifyPriceEvidenceContent(html, {
  quotedText,
  quoted_text,
  unitCostCents,
  unit_cost_cents,
  toleranceCents = 0,
} = {}) {
  const quote = quotedText ?? quoted_text ?? '';
  const cost = unitCostCents ?? unit_cost_cents;
  const pageText = stripHtmlToText(html);
  // The matching amount must be in the quoted passage, not elsewhere on the page.
  const quoteTokens = tokenizeEvidenceText(quote);
  const pageTokens = tokenizeEvidenceText(pageText);
  const quoted = {
    match: quoteTokens.length >= 2
      && ` ${pageTokens.join(' ')} `.includes(` ${quoteTokens.join(' ')} `),
    method: 'exact_token_stream',
    quote_tokens: quoteTokens.length,
  };
  const price = findMatchingPriceToken(quote, cost, { toleranceCents });
  const mismatchReasons = [];
  if (!quoted.match) mismatchReasons.push('quoted_text_not_found');
  if (!price.match) mismatchReasons.push('unit_cost_not_found');
  const matched = mismatchReasons.length === 0;
  return {
    verification_status: matched ? 'verified' : 'mismatch',
    matched,
    mismatch_reasons: mismatchReasons,
    quoted_text: quoted,
    unit_cost: price,
    match_version: PRICE_EVIDENCE_MATCH_VERSION,
  };
}
