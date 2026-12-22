import { TOOLS } from "./tools";

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

// Turns a key press into an editor action. Returns nothing for keys the editor
// doesn't use, so the browser keeps them.
export function keyAction(event, { marks, viewport, undo, redo, save, doc }) {
  const key = event.key.toLowerCase();
  const some = marks.selected.length > 0;
  if (event.ctrlKey || event.metaKey) {
    return {
      z: event.shiftKey ? redo : undo,
      y: redo,
      s: save,
      d: some ? marks.duplicate : () => {},
      a: () => { marks.pickTool("select"); marks.select(doc.objects.map((object) => object.id)); },
    }[key];
  }
  if (event.altKey) return undefined;
  if (some && (key === "delete" || key === "backspace")) return marks.remove;
  if (some && (key === "]" || key === "[")) return () => marks.reorder(key === "]" ? 1 : -1);
  if (some && ARROWS[event.key]) {
    const [x, y] = ARROWS[event.key];
    const far = event.shiftKey ? 10 : 1;
    return () => marks.nudge(x * far, y * far);
  }
  if (key === "0") return viewport.fit;
  if (key === "+" || key === "=") return () => viewport.zoomBy(1.3);
  if (key === "-") return () => viewport.zoomBy(1 / 1.3);
  // Holding Space drags the photo, so it mustn't press the last button clicked.
  if (key === " ") return event.target.matches?.(":focus-visible") ? undefined : () => {};
  const tool = TOOLS.find((item) => item.key === key);
  return tool && (() => marks.pickTool(tool.value));
}