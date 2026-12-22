// TEMPORARY test aid, removed once the photo screens are checked.
// Each scenario drives the real screen the way a person would.
import { JOBS, calls, db, failNext, files } from "./fakeServer";
import { drag, find, nameOf, press, tap, tiles, type, until, wait } from "./hands";

const address = () => new URLSearchParams(window.location.search);
const listed = () => calls.filter((name) => name === "list").length;
const photosReady = () => until(() => tiles().length > 5, "photos");

async function gallery(check) {
  await photosReady();
  check("photos show with day headings", document.querySelectorAll("[aria-label^='Select all photos from']").length > 0);
  check("one request filled the first screen", listed() === 1, calls);
  await tap("Select");
  await tap(tiles()[0]);
  await tap(tiles()[3], { shiftKey: true });
  check("shift selects a range", document.querySelectorAll("[role=checkbox][aria-label=Select][aria-checked=true]").length === 4);
  await press("Escape");
  check("Escape leaves selecting", !find("Clear selection"));
  const search = document.querySelector("input[type=search]");
  await type(search, "oak");
  await until(() => tiles().length && tiles().every((tile) => nameOf(tile).includes("Oak & Iron")), "search results");
  check("search filters on the server", address().get("q") === "oak", window.location.search);
  await type(search, "");
  await until(() => tiles().some((tile) => nameOf(tile).includes("Riverside")), "all photos again");
  await tap(tiles()[2]);
  await until(() => document.querySelector("[role=dialog] img"), "the viewer");
  await wait(300);
  const first = address().get("photo");
  await press("ArrowRight");
  check("arrow keys move between photos", address().get("photo") && address().get("photo") !== first, first);
  await press("Escape");
  await wait(300);
  check("Escape closes the viewer", !address().get("photo"), window.location.search);
}

async function markup(check) {
  await photosReady();
  const before = listed();
  await tap(tiles()[1]);
  await until(() => document.querySelector("[role=dialog] img"), "the viewer");
  await tap("Mark up");
  const board = () => document.querySelector("canvas[aria-label^='Photo with']");
  await until(board, "the editor");
  await wait(700);
  const marks = () => Number(board().getAttribute("aria-label").match(/\d+/)[0]);
  const draw = async (tool, points) => { await tap(tool); await drag(board().parentElement, points); };
  await draw("Pen", [[0.2, 0.2], [0.3, 0.28], [0.36, 0.2], [0.42, 0.3]]);
  await draw("Arrow", [[0.7, 0.15], [0.55, 0.35]]);
  await draw("Line", [[0.15, 0.85], [0.45, 0.85]]);
  await draw("Rectangle", [[0.5, 0.4], [0.68, 0.62]]);
  await draw("Circle", [[0.72, 0.62], [0.86, 0.84]]);
  await draw("Highlighter", [[0.2, 0.5], [0.45, 0.5]]);
  await draw("Hide an area", [[0.3, 0.6], [0.42, 0.76]]);
  await draw("Numbered marker", [[0.24, 0.35]]);
  await draw("Numbered marker", [[0.24, 0.45]]);
  check("nine marks drawn", marks() === 9, marks());
  await draw("Dimension", [[0.25, 0.12], [0.6, 0.12]]);
  await type(await until(() => document.querySelector("[role=dialog] input[aria-label]"), "the measurement box"), "6'-3 3/8\"");
  await press("Enter");
  await draw("Text", [[0.55, 0.9]]);
  await type(await until(() => document.querySelector("textarea[aria-label=Text]"), "the text box"), "Verify wall\nbefore install");
  await tap("Done");
  check("eleven marks drawn", marks() === 11, marks());
  await tap("Undo");
  await tap("Undo");
  const undone = marks();
  await tap("Redo");
  await tap("Redo");
  check("undo and redo step through the edits", undone < 11 && marks() === 11, [undone, marks()]);
  await tap("Save");
  await until(() => db.MediaAnnotation.rows.length === 1, "the first save");
  await until(() => !board(), "the editor to close");
  const [saved] = db.MediaAnnotation.rows;
  const { objects } = saved.document;
  const asset = db.MediaAsset.rows.find((row) => row.id === saved.media_id);
  const having = (kind) => objects.filter((one) => one.type === kind);
  check("every mark was saved as its own object", objects.length === 11 && new Set(objects.map((one) => one.id)).size === 11, objects.length);
  check("the measurement is kept exactly as typed", having("dimension")[0]?.text === "6'-3 3/8\"", having("dimension"));
  check("numbered markers count up", having("marker").map((one) => one.label).join() === "1,2", having("marker"));
  check("the original file was not touched", asset.objects.original.key.startsWith("https://"), asset.objects.original);
  check("a marked-up copy was stored", files.has(asset.objects.edited_preview?.key), asset.objects.edited_preview);
  check("the gallery was not reloaded", listed() === before, [before, listed()]);
  await wait(500);
  await tap("Mark up");
  await until(board, "the editor again");
  await wait(700);
  check("marks come back editable", marks() === 11, marks());
  const [box] = having("rect");
  const area = board().getBoundingClientRect();
  const scale = Math.min((area.width - 32) / 4000, (area.height - 32) / 3000);
  const place = (x, y) => [(area.width / 2 + (x - 2000) * scale) / area.width, (area.height / 2 + (y - 1500) * scale) / area.height];
  await tap("Select");
  await drag(board().parentElement, [place(box.cx - box.w / 2, box.cy)]);
  await press("Delete");
  check("one mark can be picked and deleted", marks() === 10, marks());
  await tap("Save");
  await until(() => db.MediaAnnotation.rows.length === 2, "the second save");
  check("the first version is still there", db.MediaAnnotation.rows.map((row) => row.document.objects.length).join() === "11,10", db.MediaAnnotation.rows.length);
}

const paint = (color, text) => new Promise((done) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 2400, height: 1600 });
  const context = canvas.getContext("2d");
  context.fillStyle = color;
  context.fillRect(0, 0, 2400, 1600);
  Object.assign(context, { fillStyle: "#fff", font: "bold 300px sans-serif" });
  context.fillText(text, 300, 900);
  canvas.toBlob((blob) => done(new File([blob], `${text}.jpg`, { type: "image/jpeg", lastModified: Date.now() })), "image/jpeg", 0.9);
});

async function dropFiles(list) {
  const transfer = new DataTransfer();
  list.forEach((file) => transfer.items.add(file));
  const page = document.querySelector("section[aria-label^='Photos']");
  for (const kind of ["dragenter", "dragover", "drop"]) page.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: transfer }));
  await wait(100);
}

async function upload(check) {
  await photosReady();
  const [requests, stored] = [listed(), db.MediaAsset.rows.length];
  const tray = () => document.querySelector("section[aria-label='Photo uploads']")?.textContent || "";
  const added = () => db.MediaAsset.rows.slice(stored);
  const photos = [await paint("#7c3aed", "One"), await paint("#0e7490", "Two"), await paint("#b45309", "Three")];
  await dropFiles(photos);
  await until(() => /Adding/.test(tray()), "the upload tray");
  await until(() => /3 photos added/.test(tray()), "three uploads", 20000);
  check("three photos were stored once each", added().length === 3, added().length);
  check("original, preview and thumbnail were all kept", added().every((row) => Object.keys(row.objects).length === 3), added()[0]?.objects);
  check("they appear without reloading the gallery", listed() === requests && tiles().length > 0, [requests, listed()]);
  check("they went to the open job", added().every((row) => row.work_order_id === JOBS[0].id));
  await dropFiles([photos[0]]);
  await wait(2500);
  check("adding the same photo again makes no copy", added().length === 3, added().length);
  failNext("complete_uploads");
  await dropFiles([await paint("#15803d", "Four")]);
  await until(() => added().filter((row) => row.file_name === "Four.jpg" && row.status === "ready").length === 1, "the retried upload", 25000);
  await wait(1200);
  check("a failed upload retried by itself", !/didn't upload/.test(tray()), tray());
  await dropFiles([new File(["hello"], "notes.txt", { type: "text/plain" })]);
  await until(() => /didn't upload/.test(tray()), "the refused file");
  check("a file that isn't a photo is refused", added().every((row) => row.file_name !== "notes.txt"));
}

async function bulk(check) {
  await photosReady();
  const total = db.MediaAsset.rows.length;
  const newest = db.MediaAsset.rows.filter((row) => row.status === "ready").sort((a, b) => (a.captured_at < b.captured_at ? 1 : -1)).slice(0, 2);
  await tap("Select");
  await tap(tiles()[0]);
  await tap(tiles()[1]);
  await tap("Tag");
  await tap(await until(() => [...document.querySelectorAll("[data-radix-popper-content-wrapper] [role=checkbox]")].find((one) => one.textContent === "After"), "the tag list"));
  await until(() => newest.every((row) => row.tags.includes("After")), "the tag");
  check("one tag went on both photos", true);
  await press("Escape");
  await wait(300);
  await tap("Move");
  await tap(await until(() => [...document.querySelectorAll("[role=dialog] li button")].find((one) => one.textContent.includes("Oak & Iron")), "the job list"));
  await until(() => newest.every((row) => row.client_name === "Oak & Iron BBQ"), "the move");
  check("both photos moved to the other job", true);
  await wait(500);
  await tap("Select");
  await tap(tiles()[0]);
  await tap(/^Select all \d/);
  await until(() => document.body.textContent.includes(`${total} selected`), "every photo selected");
  check("select all reaches photos not loaded yet", true);
  await tap("Clear selection");
  await tap("Select");
  await tap(tiles()[0]);
  await tap("Delete");
  const question = await until(() => document.querySelector("[role=alertdialog]"), "the delete question").catch(() => null);
  if (question) await tap([...question.querySelectorAll("button")].find((one) => /Delete/.test(one.textContent)));
  await until(() => db.MediaAsset.rows.filter((row) => row.status === "deleted").length === 1, "the delete");
  check("a deleted photo is kept so it can come back", db.MediaAsset.rows.length === total);
  await tap(await until(() => find("Undo"), "the undo button"));
  await until(() => db.MediaAsset.rows.every((row) => row.status === "ready"), "the restore");
  check("undo brings it back", true);
}

export const SCENARIOS = {
  look: async () => {},
  viewer: async () => {
    await photosReady();
    await tap(tiles()[1]);
  },
  editor: async () => {
    await photosReady();
    await tap(tiles()[1]);
    await until(() => document.querySelector("[role=dialog] img"), "the viewer");
    await tap("Mark up");
    await until(() => document.querySelector("canvas[aria-label^='Photo with']"), "the editor");
    await wait(700);
    const board = document.querySelector("canvas[aria-label^='Photo with']").parentElement;
    await tap("Dimension");
    await drag(board, [[0.3, 0.4], [0.7, 0.4]]);
  },
  gallery, markup, upload, bulk,
};