// Spreadsheet programs run a cell that starts with one of these characters as a
// formula. A leading apostrophe turns it into plain text. Real numbers such as
// -12.50 or -$1,200 are left alone so totals still add up.
const FORMULA_START = /^\s*[=+\-@]|^[\t\r]/;
const PLAIN_NUMBER = /^[+-]?\$?[\d,]*\.?\d+%?$/;

export function csvSafe(value) {
  const text = String(value ?? "");
  return FORMULA_START.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
}