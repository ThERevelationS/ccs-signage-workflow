// TEMPORARY test aid, removed once the photo screens are checked.
import { install } from "./install";
import { SCENARIOS } from "./scenarios";
import { DOC_RUNS } from "./docs";

const lines = [];
let board = null;
function show() {
  if (!board) {
    board = document.createElement("pre");
    board.style.cssText = "position:fixed;left:0;bottom:0;z-index:99999;margin:0;padding:6px 8px;background:#000;color:#0f0;font:11px/1.35 monospace;max-width:100vw;max-height:70vh;overflow:auto;white-space:pre-wrap;pointer-events:none";
    document.body.append(board);
  }
  board.textContent = lines.join("\n");
}
const say = (text) => { lines.push(text); show(); };
export const check = (name, passed, detail) => say(`${passed ? "PASS" : "FAIL"} ${name}${passed ? "" : ` :: ${JSON.stringify(detail)?.slice(0, 220)}`}`);

export function start(name) {
  install();
  const run = { ...SCENARIOS, ...DOC_RUNS }[name];
  if (!run) return;
  window.addEventListener("error", (event) => say(`ERROR ${event.message}`));
  window.addEventListener("unhandledrejection", (event) => say(`REJECTED ${event.reason?.message || event.reason}`));
  setTimeout(() => {
    run(check).then(() => { if (lines.length) say("DONE"); }, (error) => say(`STOPPED ${error.message}`));
  }, 1500);
}