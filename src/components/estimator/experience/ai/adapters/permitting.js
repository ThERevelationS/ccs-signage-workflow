export const permittingQuestionMap = Object.freeze({
  offices: "Which jurisdiction and office names did the customer or staff provide for this job?",
});

const readName = (value) => {
  if (typeof value !== "string" || /[\r\n]|https?:\/\//i.test(value)) return "";
  const name = value.trim();
  return name.length >= 2 && name.length <= 120 ? name : "";
};

export function preparePermittingDraft(draft) {
  const preview = [];
  const seen = new Set();
  for (const office of Array.isArray(draft?.offices) ? draft.offices.slice(0, 10) : []) {
    const jurisdiction = readName(office?.jurisdiction);
    const name = readName(office?.office_name);
    if (!jurisdiction || !name) continue;
    const key = JSON.stringify([jurisdiction.toLowerCase(), name.toLowerCase()]);
    if (seen.has(key)) continue;
    seen.add(key);
    preview.push({
      label: `Office lead ${preview.length + 1}`,
      fields: [
        { label: "Jurisdiction", value: jurisdiction, safeDefault: false },
        { label: "Office", value: name, safeDefault: false },
      ],
    });
  }
  return {
    edit: null,
    preview,
    issues: preview.length ? [] : [permittingQuestionMap.offices],
  };
}
