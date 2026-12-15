import { keywordWindows } from './ai-extract-guard.mjs';

export const EXTRACT_PROMPT_VERSION = 4;
export const EXTRACT_PAGE_TEXT_CAP = 8000;
const ANSWER_RULES = 'Return up to two strongest candidates per missing role; omit the role when no source proves it. Return {role, office_name, phone, email, address, quote, source_url}. The quote must be a verbatim responsibility sentence (or explicit named official/title attestation) for this jurisdiction and role, with the actual institutional name or official title in the same passage. Use the shortest contiguous excerpt that proves the duty, at most 400 characters. Include the adjacent heading only if needed and within that limit. Use the office or title that the passage actually assigns the duty to, not a different title in a nearby roster. Include contact details only when the page associates them with that provider. Do not echo seeded names, use a person alone, or invent a provider. Ignore navigation, fees, meeting times, and forms that do not say who does the work.';
const INSTRUCTIONS = `Permit-office evidence hunt. Each unit includes jurisdiction, missing office roles, and official pages as {url, text}. If proof_expectation is present, search first for that exact proof; do not substitute a weaker or unrelated fact. ${ANSWER_RULES} Finding nothing is a normal outcome, never an impossible unit: omit unproven roles and return an empty answers array when nothing is provable. The error escape exists only for unit data that is corrupt or unreadable — absent evidence is not corrupt data.`;

export function buildExtractUnit(id, meta, pages) {
  const selected = pages.slice(0, 12);
  const budget = Math.floor(EXTRACT_PAGE_TEXT_CAP / selected.length);
  const trim = selected.map((p) => {
    const full_text = String(p.full_text || p.text || '').slice(0, 60000);
    return { url: p.url, full_text, text: keywordWindows(full_text, budget) };
  }).filter((p) => p.text);
  if (!trim.length) return null;
  const data = {
    jurisdiction: `${meta.jurisdiction}, ${meta.state}${meta.county ? ` (${meta.county})` : ''}`,
    offices: meta.offices,
    pages: trim.map(({ url, text }) => ({ url, text })),
    proof_expectation: meta.proof_expectation || null,
  };
  return {
    id, kind: 'ai-extract', data, instructions: INSTRUCTIONS,
    prompt: `${INSTRUCTIONS}\nUNIT DATA: ${JSON.stringify(data)}`,
    schema: { answers: [{ role: 'sign_permit', office_name: 'required exact institutional name or official title from the quote', phone: 'string|null', email: 'string|null', address: 'string|null', quote: 'verbatim responsibility passage containing office_name', source_url: 'one of the page urls' }] },
    meta: { ...meta, pages: trim, prompt_version: EXTRACT_PROMPT_VERSION },
  };
}

export function upgradeExtractUnit(unit) {
  if (!unit.id?.startsWith('loc-') || unit.kind !== 'ai-extract' || unit.meta?.prompt_version >= EXTRACT_PROMPT_VERSION) return unit;
  if (!Array.isArray(unit.meta?.pages)) return unit;
  return buildExtractUnit(unit.id, unit.meta, unit.meta.pages) || unit;
}
