export const MAX_JOB_PHOTOS = 10;
export const MAX_JOB_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_JOB_ANSWERS = 20;
export const MAX_JOB_ANSWER_LENGTH = 600;
export const JOB_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const jobPhotoSizeAllowed = (size) =>
  Number.isFinite(size) && size > 0 && size <= MAX_JOB_PHOTO_BYTES;

const textList = (value, count, length) => (Array.isArray(value) ? value : [])
  .filter((text) => typeof text === "string")
  .map((text) => text.trim().slice(0, length)).filter(Boolean).slice(0, count);

export function readJobBrief(brief) {
  const fields = ["observations", "facts", "unknowns", "questions"];
  if (!fields.every((key) => Array.isArray(brief?.[key]))) {
    throw new Error("The gateway did not return a usable job brief.");
  }
  return {
    observations: textList(brief.observations, 8, 350),
    facts: textList(brief.facts, 8, 350),
    unknowns: textList(brief.unknowns, 8, 350),
    questions: [...new Set(textList(brief.questions, 8, 300))],
  };
}

export function remainingJobQuestions(questions, answered = []) {
  const seen = new Set(answered.map(({ question }) => question.toLowerCase()));
  return textList(questions, 8, 300).filter((question) => {
    const key = question.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Adapter issues are phrased as questions (each adapter's questionMap) and
// block approval until the draft carries the fact. Collecting them into the
// answer loop lets staff supply the missing fact without starting over — the
// answers ride the same job_plan replan payload as model-question answers.
// The product label prefix lets the model route answers to the right product
// when several products block at once.
export function blockingJobQuestions(products, prepareByKey) {
  if (!Array.isArray(products)) return [];
  const questions = [];
  for (const row of products) {
    if (!row || row.module_key === "permitting") continue;
    const prepare = prepareByKey?.[row.module_key];
    if (typeof prepare !== "function") continue;
    const prepared = prepare(row.draft);
    if (!prepared || prepared.edit || !Array.isArray(prepared.issues)) continue;
    const label = typeof row.label === "string" ? row.label.trim().slice(0, 80) : "";
    for (const issue of prepared.issues) {
      if (typeof issue === "string" && issue.trim()) questions.push(label ? `${label}: ${issue.trim()}` : issue.trim());
    }
  }
  return [...new Set(questions)].slice(0, 8);
}

export function recordJobAnswers(previous, questions, entries) {
  const next = [...previous];
  questions.forEach((question, index) => {
    const answer = entries[index]?.trim().slice(0, MAX_JOB_ANSWER_LENGTH);
    if (answer) next.push({ question, answer });
  });
  if (next.length > MAX_JOB_ANSWERS || JSON.stringify(next).length > 20000) {
    throw new Error("These answers exceed the intake limit. Shorten them before continuing.");
  }
  return next;
}
