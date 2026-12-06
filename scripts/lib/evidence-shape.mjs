// Evidence-shape vocabulary — SHARED between the authority verifier's strict
// gates and the deterministic extraction pipeline. Extraction must aim at
// exactly the evidence shape the verifier accepts; keeping these patterns in
// one module is what stops the two ends of the pipeline drifting apart.
//
// Everything in here is a pure constant/function — no process side effects,
// so any worker may import it freely.

// A "responsibility quote" must actually talk about permitting work — v1-era
// extraction stamped footers, nav menus, privacy policies and welcome text as
// quotes (>=20 chars, no NOT_FOUND words → passed). Requiring topic language
// rejects boilerplate while keeping real referral/permitting statements.
export const QUOTE_TOPIC = /permit|inspection|licen[cs]e|application|ordinance|enforce|planning|zoning|building|sign\b|electric|right.?of.?way|road depart|roadway|encroach|historic|landmark|plat|subdivis|variance|appeal|code official|certificate|fee schedule|land use/i;
// Nav-labels ("Ordinances Planning & Zoning") carry topic words but state no
// responsibility. Require an action/verb — or a "Title: Person" pattern, or
// enough length to be real prose — before a quote can evidence a role.
export const QUOTE_ACTION = /\b(is|are|was|were|has|have|do|does|shall|must|will|may|can)\b|administ|issu|review|enforc|responsib|approv|inspect|contact|call\b|visit|submit|obtain|requir|process|handl|oversee|maintain|regulat|licens|adopt|provid|manag|coordinat|located/i;
// "Zoning Zoning Inspector" — an office TITLE, not a responsibility quote. It
// sneaks past topic+action checks ("Inspector" contains "inspect"). A real
// quote has content beyond the title vocabulary; stripping every role/agent/
// glue word from a title-only quote leaves ~nothing.
export const TITLE_WORDS = /permit|inspection|inspector|licen[cs]e|application|ordinance|enforce|planning|planner|zoning|building|sign|electric|right|way|road|encroach|historic|landmark|plat|subdivis|variance|appeal|code|official|certificate|fee|schedule|land|use|department|commission|authority|office|officer|director|administrator|administration|clerk|city|county|township|village|municipal|of|the|for|and|dept|local|individual|or|board|review|agent|contact|staff|safety|public|service|works|division|section|unit|area|state|general|engineer|trustee|surveyor|sanitarian|supervisor|superintendent|manager|assistant|chief|marshal|warden|regional|district|joint|association|council|visit|website|resources?|learn|click|here|view|download|link|page|menu|search|login|portal|next|info(?:rmation)?|details|print|share/gi;
const cleanStr = (s) => String(s || '').trim();
export const titleOnly = (q) => cleanStr(q).replace(TITLE_WORDS, ' ').replace(/[^a-z0-9]/gi, '').length < 10;
export const quoteEvidences = (q) => QUOTE_TOPIC.test(q) && !titleOnly(q) && (q.length >= 60 || QUOTE_ACTION.test(q) || /:\s*[A-Z][a-z]+\s+[A-Z]/.test(q));
// The strict keyword-rescue verb family — a real responsibility sentence.
export const RESP_VERB = /permits?|issu|review|administ|inspect|enforc/i;

// Extraction prefers a provider doing the work, not a sentence merely
// mentioning an application, fee, meeting, or permit requirement.
const RESPONSIBILITY_ACTION = /\b(?:responsible for|in charge of|(?:will|shall|must|to) (?:administer|issue|review|process|enforce|approve|inspect|handle|oversee|regulate)|administer(?:s|ed|ing)|issu(?:es|ed|ing)|review(?:s|ed|ing)|process(?:es|ed|ing)|enforc(?:es|ed|ing)|approv(?:es|ed|ing)|inspect(?:s|ed|ing)|regulat(?:es|ed|ing)|handles|oversees|submit(?:ted)? .{0,90}\bto|apply (?:at|through|to)|(?:are|is) (?:available|obtained) from|contact)\b/i;
const DIRECTORY_ATTESTATION = /\b(?:zoning|building|electrical) (?:inspector|official|administrator|officer)[: ]+\s*([a-z'-]+ [a-z'-]+)\s+(?=\(?\d{3}[-.) ])/i;

export function extractionQuoteRank(quote, jurisdiction) {
  if (quote.length < 20 || !quoteEvidences(quote) || /^(?:home\b|welcome\b|skip to\b|contact us\b|(?:how|where|when|who|what|why|can i|do i|is a|are there)\b[^.!]*\?\s*$)/i.test(quote)) return 0;
  if (RESPONSIBILITY_ACTION.test(quote)) return 2;
  const directoryName = quote.match(DIRECTORY_ATTESTATION)?.[1] || '';
  return extractPersonTitle(quote, jurisdiction) || /^[A-Z][a-z'-]+ [A-Z][a-z'-]+$/.test(directoryName) ? 1 : 0;
}

// ── Extraction-side quote shaping ────────────────────────────────────────
// Not every quoteEvidences-passing block is equally good: a full sentence with
// a responsibility verb beats a bare title-with-verb by a mile, and FAQ
// questions/headings/nav labels are negative evidence even when they carry
// topic words. quoteShapeScore ranks candidate quote blocks so extraction
// picks the BEST evidence a crawl saw instead of the first keyword hit.
export function quoteShapeScore(q0) {
  const q = cleanStr(q0);
  if (q.length < 12) return -10;
  let s = 0;
  if (QUOTE_TOPIC.test(q)) s += 1;
  if (QUOTE_ACTION.test(q)) s += 2;
  if (RESP_VERB.test(q)) s += 2;
  if (/\b(?:responsible for|in charge of|handles?|oversees?|administers?|issues?|issues? out|processes|reviews?|enforces?|inspects?|approves?)\b/i.test(q)) s += 2;
  if (q.length >= 60) s += 1;
  if (q.length >= 120) s += 1;
  if (/[.!?](\s|$)/.test(q)) s += 1; // sentence punctuation — real prose
  if (titleOnly(q)) s -= 4;
  // FAQ questions are not statements of responsibility — the ANSWER carries
  // the evidence, so a question-led block is weaker (never negative enough
  // to discard, the answer often follows in the same window).
  if (/^(do i|how do|what|when|where|can i|who|which)\b/i.test(q) || /\?\s*$/.test(q)) s -= 1;
  // Nav/menu shapes: short fragments, ampersand-joined labels, pipes.
  if (/\||»|›/.test(q)) s -= 2;
  if (/^(home|welcome|menu|navigation|skip to|search)\b/i.test(q)) s -= 4;
  if (/^(frequently asked questions|faqs?)\b/i.test(q)) s -= 3;
  // Nav-chrome-led fragments ("Visit Website Building Department") — chrome
  // verbs dressed as a quote; nearly always worse than any real prose block.
  if (/^(visit|view|click|download|read more|learn more|resources?|website)\b/i.test(q)) s -= 4;
  // Screaming-caps fragments are headings/menus, not prose.
  const letters = q.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 12) {
    const upper = letters.replace(/[^A-Z]/g, '').length / letters.length;
    if (upper > 0.7) s -= 2;
  }
  // Title Case density: real responsibility sentences are mostly lowercase
  // prose with capitalized proper nouns. A block where nearly every word is
  // Capitalized is a department listing or nav concatenation ("Allen County
  // Veterans Service Commission Building Department") — it accidentally
  // accrues topic/action/verb points from bare office names ("Enforcement",
  // "Commission") without stating anything.
  const words = q.split(/\s+/).filter((w) => /[a-zA-Z]/.test(w) && !/^[a-z]*\d/.test(w));
  if (words.length >= 5) {
    const capped = words.filter((w) => /^[A-Z]/.test(w) && !/^[A-Z]{2,}$/.test(w)).length;
    if (capped / words.length > 0.72) s -= 4;
  }
  return s;
}

// ── Person+title attestation mining ─────────────────────────────────────
// "Scott Burkey Zoning Inspector" / "Zoning Inspector: Merri Braucher" —
// fragments that verify a role AND name the human who holds the office.
// Brett's call (2026-12-04): these stay valid evidence — they must not fail
// offices — but the person named is contact data the product wants. This
// extractor pulls the name conservatively: both words must be non-title
// vocabulary and not echo the jurisdiction's own place name.
// Common US first names — the precision anchor. Without it, capitalized
// nav/prose pairs ("Main Content", "Upcoming Meetings") pass as people.
const FIRST_NAMES = new Set(('james john robert michael william david richard joseph thomas charles christopher daniel matthew anthony mark donald steven paul andrew joshua kenneth kevin brian george edward ronald timothy jason jeffrey ryan jacob gary nicholas eric jonathan stephen larry justin scott brandon benjamin samuel gregory frank alexander patrick raymond jack dennis jerry tyler aaron jose adam henry nathan douglas zachary peter kyle walter ethan jeremy harold keith christian roger noah gerald carl terry sean austin arthur lawrence jesse dylan bryan joe jordan billy bruce albert gabriel logan alan juan wayne ralph roy eugene randy vincent russell elijah bobby philip todd mary patricia jennifer linda elizabeth barbara susan jessica sarah karen nancy lisa betty margaret sandra ashley kimberly emily donna michelle dorothy carol amanda melissa deborah stephanie rebecca sharon laura cynthia kathleen amy shirley angela helen anna brenda pamela nicole emma samantha katherine christine debra rachel catherine carolyn janet ruth maria olivia heather diane julie joyce victoria kelly christina joan evelyn lauren judith andrea hannah megan cheryl jacqueline martha madison teresa gloria sara janice ann abigail kathryn theresa merri jim kristin dominic joni').split(' '));
export function extractPersonTitle(q0, jurisdiction = '') {
  const q = cleanStr(q0).replace(/\s+/g, ' ');
  if (!q || q.length > 90) return null; // fragments only — prose yields junk pairs
  const TWS = new RegExp(TITLE_WORDS.source, 'i');
  if (!TWS.test(q)) return null; // a title word must appear somewhere
  const TW = new RegExp('^(?:' + TITLE_WORDS.source + ')$', 'i');
  const jw = new Set(String(jurisdiction).toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3));
  const re = /\b([A-Z][a-z]{2,}) ([A-Z][a-z]{2,})\b/g;
  let m;
  while ((m = re.exec(q))) {
    const [full, w1, w2] = m;
    if (!FIRST_NAMES.has(w1.toLowerCase())) continue; // precision anchor
    if (TW.test(w1) || TW.test(w2)) continue; // title vocabulary — not a person
    if (jw.has(w1.toLowerCase()) || jw.has(w2.toLowerCase())) continue; // place-name echo
    return { name: full };
  }
  return null;
}
