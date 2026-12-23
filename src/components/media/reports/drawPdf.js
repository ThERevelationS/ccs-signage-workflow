// Draws laid-out pages into a PDF. The font travels inside the file, so accents,
// fractions and degree signs look the same on every device.
import { withoutHints } from "./fontFile";
import { COLORS } from "./layout/flow";
import { fit } from "./layout/pictures";

const FONT = "Report";

// `files` holds the two weights of the font: { normal, bold }.
export function openPdf(jsPDF, orientation, files) {
  const doc = new jsPDF({ orientation, unit: "pt", format: "letter", putOnlyUsedFonts: true });
  for (const [style, file] of Object.entries(files)) {
    const bytes = withoutHints(file);
    let text = "";
    for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    doc.addFileToVFS(`${style}.ttf`, text);
    doc.addFont(`${style}.ttf`, FONT, style);
  }
  return doc;
}

// How wide text will be, and which characters the font has.
export function fontsOf(doc) {
  const [normal, bold] = ["normal", "bold"].map((style) => {
    const { metadata } = doc.setFont(FONT, style).internal.getFont();
    const widths = new Map();
    const widthOf = (char) => {
      if (!widths.has(char)) widths.set(char, metadata.widthOfGlyph(metadata.characterToGlyph(char.charCodeAt(0))) / 1000);
      return widths.get(char);
    };
    return { widthOf, has: (char) => char.length === 1 && metadata.characterToGlyph(char.charCodeAt(0)) > 0 };
  });
  return {
    has: normal.has,
    measure(text, size, heavy) {
      let width = 0;
      for (const char of text) width += (heavy ? bold : normal).widthOf(char);
      return width * size;
    },
  };
}

const DRAW = {
  text(doc, { text, x, y, size, bold, color }) {
    doc.setFont(FONT, bold ? "bold" : "normal").setFontSize(size).setTextColor(color).text(text, x, y);
  },
  box(doc, { x, y, width, height, fill, stroke }) {
    if (fill) doc.setFillColor(fill);
    else doc.setDrawColor(stroke).setLineWidth(0.9);
    doc.rect(x, y, width, height, fill ? "F" : "S");
  },
  line(doc, { x1, y1, x2, y2, color, weight = 0.6 }) {
    doc.setDrawColor(color).setLineWidth(weight).line(x1, y1, x2, y2);
  },
  // Fitted again to the photo's real shape, so one whose recorded size was wrong
  // still isn't stretched.
  photo(doc, { key, x, y, width, height }, { photos }) {
    const file = photos.get(key);
    if (!file) return DRAW.text(doc, { text: "This photo couldn't be opened.", x: x + 6, y: y + 14, size: 8, color: COLORS.soft });
    const [wide, tall] = fit([file.width, file.height], width, height);
    return doc.addImage(file.bytes, "JPEG", x + (width - wide) / 2, y + (height - tall) / 2, wide, tall, key);
  },
  logo: (doc, { x, y, width, height }, { logo }) => doc.addImage(logo.bytes, "PNG", x, y, width, height, "logo", "FAST"),
};

// `photos` holds the picture files by key: { bytes, width, height }.
export function drawPages(doc, pages, { photos, logo, title, author }) {
  doc.setProperties({ title, author });
  pages.forEach((marks, place) => {
    if (place) doc.addPage();
    for (const mark of marks) DRAW[mark.kind](doc, mark, { photos, logo });
  });
}