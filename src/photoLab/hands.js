// TEMPORARY test aid, removed once the photo screens are checked.
// Clicks, types and drags on the real screen.
export const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

export async function until(look, name, ms = 9000) {
  for (const started = Date.now(); Date.now() - started < ms;) {
    const found = look();
    if (found) return found;
    await wait(60);
  }
  throw new Error(`waited for ${name}`);
}

const shown = (element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
export const nameOf = (element) => (element.getAttribute("aria-label") || element.textContent || "").trim();
const CLICKABLE = "button,a,[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=radio],[role=checkbox],[role=option],[role=tab],input,textarea,label";
export const find = (name, from = document) => [...from.querySelectorAll(CLICKABLE)].find((element) => shown(element) && (name instanceof RegExp ? name.test(nameOf(element)) : nameOf(element) === name));
export const tiles = () => [...document.querySelectorAll("button[aria-label^='Photo from'],button[aria-label^='Video from']")].filter(shown);

export async function tap(name, options = {}) {
  const element = typeof name === "object" && !(name instanceof RegExp) ? name : await until(() => find(name), `button ${name}`);
  const { left, top, width, height } = element.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, clientX: left + width / 2, clientY: top + height / 2, ...options };
  element.dispatchEvent(new PointerEvent("pointerdown", { ...at, buttons: 1 }));
  element.dispatchEvent(new MouseEvent("mousedown", at));
  element.focus?.();
  element.dispatchEvent(new PointerEvent("pointerup", at));
  element.dispatchEvent(new MouseEvent("mouseup", at));
  element.dispatchEvent(new MouseEvent("click", at));
  await wait(120);
  return element;
}

export async function type(element, text) {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value").set;
  element.focus();
  set.call(element, text);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  await wait(80);
}

export async function press(key, options = {}) {
  (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...options }));
  await wait(120);
}

// Points are shares of the element: [0.5, 0.5] is its middle.
export async function drag(element, points, options = {}) {
  const { left, top, width, height } = element.getBoundingClientRect();
  const send = (kind, [x, y]) => element.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: "mouse", isPrimary: true, button: 0, buttons: kind === "pointerup" ? 0 : 1, clientX: left + x * width, clientY: top + y * height, ...options }));
  send("pointerdown", points[0]);
  for (let index = 1; index < points.length; index += 1) {
    const [from, to] = [points[index - 1], points[index]];
    for (let step = 1; step <= 6; step += 1) {
      send("pointermove", [from[0] + ((to[0] - from[0]) * step) / 6, from[1] + ((to[1] - from[1]) * step) / 6]);
      await wait(12);
    }
  }
  send("pointerup", points.at(-1));
  await wait(120);
}