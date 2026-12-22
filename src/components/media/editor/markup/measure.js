// Measurements the way a sign shop writes them. What someone typed is kept
// exactly; inches are only the common unit underneath.
const PER_INCH = { mm: 25.4, cm: 2.54, m: 0.0254 };
const FRACTIONS = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };

export const MEASURE_UNITS = [
  { value: "ftin", label: "Feet and inches" },
  { value: "in", label: "Inches" },
  { value: "ft", label: "Decimal feet" },
  { value: "mm", label: "Millimeters" },
  { value: "cm", label: "Centimeters" },
  { value: "m", label: "Meters" },
];
export const MEASURE_PRECISIONS = [2, 4, 8, 16];

export const MEASURE_NAMES = [
  "Fascia Height", "Cabinet Width", "Letter Height", "Mounting Height", "Raceway Length", "Window Opening", "Electrical Location",
];

const tidy = (input) => String(input ?? "")
  .replace(/[½¼¾⅛⅜⅝⅞]/g, (mark) => ` ${FRACTIONS[mark]}`)
  .replace(/[′’‘`]/g, "'")
  .replace(/[″”“]|''/g, '"')
  .replace(/\s+/g, " ")
  .trim();

const NUMBER = "(\\d+(?:\\.\\d+)?|\\.\\d+)";
const METRIC = new RegExp(`^${NUMBER} ?(mm|cm|m)$`, "i");
const FEET = new RegExp(`^${NUMBER} ?(?:'|ft\\.?|feet|foot)(?: ?-? ?(.+))?$`, "i");
const INCHES = new RegExp(`^(?:${NUMBER})?(?:(?:^|[ -])(\\d+)/(\\d+))? ?("|in\\.?|inch|inches)?$`, "i");

function parseInches(text) {
  const match = INCHES.exec(text);
  if (!match || (match[1] === undefined && match[2] === undefined) || match[3] === "0") return null;
  return { value: Number(match[1] || 0) + (match[2] ? Number(match[2]) / Number(match[3]) : 0), marked: Boolean(match[4]) };
}

// Returns { inches, text } or null when it isn't a measurement. A bare number
// takes the unit already in use.
export function parseMeasure(input, unit = "in") {
  const text = tidy(input);
  if (!text) return null;
  const metric = METRIC.exec(text);
  if (metric) return { inches: Number(metric[1]) / PER_INCH[metric[2].toLowerCase()], text };
  const feet = FEET.exec(text);
  if (feet) {
    const rest = feet[2] ? parseInches(feet[2]) : { value: 0 };
    return rest ? { inches: Number(feet[1]) * 12 + rest.value, text } : null;
  }
  const inches = parseInches(text);
  if (!inches) return null;
  if (inches.marked || text.includes("/") || unit === "in" || unit === "ftin") {
    return { inches: inches.value, text: inches.marked ? text : `${text}"` };
  }
  if (unit === "ft") return { inches: inches.value * 12, text: `${text}'` };
  return { inches: inches.value / PER_INCH[unit], text: `${text} ${unit}` };
}

function withFraction(value, precision) {
  const steps = Math.round(value * precision);
  const whole = Math.floor(steps / precision);
  let top = steps % precision;
  let bottom = precision;
  while (top && top % 2 === 0) { top /= 2; bottom /= 2; }
  return top ? `${whole ? `${whole} ` : ""}${top}/${bottom}` : String(whole);
}

export function formatMeasure(inches, unit = "ftin", precision = 8) {
  if (!Number.isFinite(inches)) return "";
  if (unit === "mm") return `${Math.round(inches * PER_INCH.mm)} mm`;
  if (unit === "cm") return `${(inches * PER_INCH.cm).toFixed(1)} cm`;
  if (unit === "m") return `${(inches * PER_INCH.m).toFixed(2)} m`;
  if (unit === "ft") return `${(inches / 12).toFixed(2)}'`;
  const rounded = Math.round(inches * precision) / precision;
  if (unit === "in" || rounded < 12) return `${withFraction(rounded, precision)}"`;
  const feet = Math.floor(rounded / 12);
  return `${feet}'-${withFraction(rounded - feet * 12, precision)}"`;
}