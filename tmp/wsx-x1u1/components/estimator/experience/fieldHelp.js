export const FIELD_HELP = {
  "cnc.setup_time_percentage": {
    label: "Setup Time Percentage (%)",
    plain: "Extra labor charged for getting the CNC ready to cut each item.",
    what: "Percentage of machine time added as labor setup time per item.",
    typical: "20 (the CNC default)",
    safeDefault: true
  },
  "cnc.fixed_setup_hours": {
    label: "Fixed Setup Time (hours)",
    plain: "A flat block of setup labor added to the whole job, regardless of item count.",
    what: "Adds this many hours of setup labor once per project, on top of the per-item setup percentage.",
    typical: "0 (the CNC default \u2014 no fixed setup)",
    safeDefault: true
  }
};
export function getFieldHelp(id) {
  const entry = FIELD_HELP[id];
  return entry ? { id, ...entry } : null;
}
