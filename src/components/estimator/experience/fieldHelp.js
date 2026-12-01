// Field-help registry for Guided mode (scaffold — X1-02 expands coverage).
// Entry shape: { label, plain, what, typical, safeDefault }.
//   label:       the field's plain-language name
//   plain:       one-sentence "what is this" in shop language
//   what:        what the value does to the price/output
//   typical:     a typical value — only when a real default exists in code or
//                settings; never invented. "" when there is none.
//   safeDefault: true when the typical value is safe to leave as-is.
export const FIELD_HELP = {
  "cnc.setup_time_percentage": {
    label: "Setup Time Percentage (%)",
    plain: "Extra labor charged for getting the CNC ready to cut each item.",
    what: "Percentage of machine time added as labor setup time per item.",
    typical: "20 (the CNC default)",
    safeDefault: true,
  },
  "cnc.fixed_setup_hours": {
    label: "Fixed Setup Time (hours)",
    plain: "A flat block of setup labor added to the whole job, regardless of item count.",
    what: "Adds this many hours of setup labor once per project, on top of the per-item setup percentage.",
    typical: "0 (the CNC default — no fixed setup)",
    safeDefault: true,
  },
};

export function getFieldHelp(id) {
  const entry = FIELD_HELP[id];
  return entry ? { id, ...entry } : null;
}
