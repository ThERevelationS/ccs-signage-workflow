// Editing the list of storage rules. The company's own choices are shown as one
// row per kind of file; everything else is an exception to them.
export const FILE_KINDS = [
  { value: "photo_original", label: "Original photos" },
  { value: "video_original", label: "Original videos" },
  { value: "preview", label: "Previews and marked-up copies" },
  { value: "report", label: "Report PDFs" },
];

// Reports go where the photos go until someone chooses a place for them.
export function companyRoute(rules, category) {
  const company = rules.filter((rule) => rule.scope === "company");
  const kinds = [category, "*", ...(category === "report" ? ["photo_original"] : [])];
  const rule = kinds.map((kind) => company.find((item) => item.category === kind)).find(Boolean);
  return { provider: rule?.provider || "app", copy_to: category === "preview" ? "" : rule?.copy_to || "" };
}

// A second copy in the same place would be no copy at all.
export const withRoute = (rule, change) => {
  const next = { ...rule, ...change };
  return next.copy_to === next.provider ? { ...next, copy_to: "" } : next;
};

export function setCompanyRoute(rules, category, change) {
  const reportsHaveOwn = category === "report" || rules.some((rule) => rule.scope === "company" && ["report", "*"].includes(rule.category));
  const company = FILE_KINDS.filter(({ value }) => value !== "report" || reportsHaveOwn).map(({ value }) => {
    const rule = { scope: "company", scope_id: "", scope_label: "", category: value, ...companyRoute(rules, value) };
    return value === category ? withRoute(rule, change) : rule;
  });
  return [...company, ...rules.filter((rule) => rule.scope !== "company")];
}

export const draftOf = ({ storage, capture }) => ({
  rules: storage.rules,
  folder_template: storage.folder_template,
  file_template: storage.file_template,
  server_root_key: storage.server_root_key,
  location: capture.location,
});