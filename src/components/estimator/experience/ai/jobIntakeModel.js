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
