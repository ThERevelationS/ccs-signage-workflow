import { ArrowUpRight, Circle, Crop, DraftingCompass, EyeOff, Hash, Highlighter, MousePointer2, Pencil, Ruler, Slash, Square, Type } from "lucide-react";

export const TOOLS = [
  { value: "select", label: "Select", key: "v", icon: MousePointer2 },
  { value: "pen", label: "Pen", key: "p", icon: Pencil },
  { value: "arrow", label: "Arrow", key: "a", icon: ArrowUpRight },
  { value: "text", label: "Text", key: "t", icon: Type },
  { value: "dimension", label: "Dimension", key: "d", icon: Ruler },
  { value: "marker", label: "Numbered marker", key: "n", icon: Hash },
  { value: "line", label: "Line", key: "l", icon: Slash },
  { value: "rect", label: "Rectangle", key: "r", icon: Square },
  { value: "ellipse", label: "Circle", key: "c", icon: Circle },
  { value: "highlight", label: "Highlighter", key: "h", icon: Highlighter },
  { value: "redact", label: "Hide an area", key: "x", icon: EyeOff },
  { value: "scale", label: "Set scale", key: "s", icon: DraftingCompass },
  { value: "crop", label: "Crop", key: "k", icon: Crop },
];

const OPTIONS = {
  pen: ["color", "width", "opacity"],
  highlight: ["highlight", "width", "glow"],
  line: ["color", "width", "snap", "opacity"],
  arrow: ["color", "width", "head", "heads", "snap", "opacity"],
  rect: ["color", "width", "fill", "opacity"],
  ellipse: ["color", "width", "fill", "opacity"],
  text: ["color", "text", "bold", "align", "textBg", "opacity"],
  dimension: ["color", "text", "width", "unit", "snap"],
  marker: ["color", "marker"],
  redact: ["redact"],
  logo: ["opacity"],
};

// What can be changed for the marks that are selected, or else for the tool in
// hand. Several different marks only offer what they have in common.
export function optionsFor(tool, chosen) {
  const types = chosen.length ? chosen.map((object) => object.type) : [tool];
  const [first, ...rest] = types.map((type) => OPTIONS[type] || []);
  return first.filter((option) => rest.every((others) => others.includes(option)));
}

export const HINTS = {
  select: "Tap a mark to change it. Drag with two fingers to move around the photo.",
  scale: "Drag along something you know the size of.",
  crop: "Drag the corners, or draw a new area.",
};