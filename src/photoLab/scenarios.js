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
  await type(await until(() => document.querySelector("input[aria-label=Measurement]"), "the measurement box"), "6'-3 3/8\"");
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
  await until(() => db.MediaAsset.rows.filter((row) => row.status === "deleted").length === 1, "the delete");
  check("a deleted photo is kept so it can come back", db.MediaAsset.rows.length === total);
  await tap(await until(() => find("Undo"), "the undo button"));
  await until(() => db.MediaAsset.rows.every((row) => row.status === "ready"), "the restore");
  check("undo brings it back", true);
}

const windowWith = (text) => [...document.querySelectorAll("[role=dialog]")].find((one) => one.textContent.includes(text));
const photoShown = () => document.querySelector("[role=dialog] img[style*='scale']");
const near = (a, b, slack) => Math.abs(a - b) <= slack;
const taskOf = (id) => db.WorkOrder.rows.flatMap((job) => job.notes).find((task) => task.id === id);

async function placePin(x, y) {
  await tap(find("Tasks", document.querySelector("[role=dialog]")));
  await tap("Pin a task on the photo");
  const image = photoShown().getBoundingClientRect();
  const frame = photoShown().parentElement.parentElement;
  const area = frame.getBoundingClientRect();
  await drag(frame, [[(image.left + x * image.width - area.left) / area.width, (image.top + y * image.height - area.top) / area.height]]);
  return until(() => windowWith("Pin a task here"), "the new task window");
}
const pinIsOn = (label, x, y) => {
  const pin = document.querySelector(`button[aria-label^='${label}']`).getBoundingClientRect();
  const image = photoShown().getBoundingClientRect();
  return near(pin.left + pin.width / 2, image.left + x * image.width, 2) && near(pin.bottom, image.top + y * image.height, 2);
};
async function pickExisting(count) {
  await tap("Use photos this job already has");
  const picker = await until(() => windowWith("From the photos of"), "the photo picker");
  const choices = await until(() => { const all = [...picker.querySelectorAll("button[aria-label^='Photo from']")]; return all.length > 4 && all; }, "photos to pick");
  for (let index = 0; index < count; index += 1) await tap(choices[index]);
  await tap(count === 1 ? "Add 1 photo" : `Add ${count} photos`);
}

async function pins(check) {
  await photosReady();
  await tap(tiles()[1]);
  await until(photoShown, "the photo");
  await wait(600);
  const box = await placePin(0.62, 0.35);
  await type(box.querySelector("#new-task"), "Repair the damaged corner");
  await tap(box.querySelector("[role=switch]"));
  await tap("Add task");
  await until(() => document.querySelector("button[aria-label^='Pin 1']"), "the pin");
  await wait(300);
  const [link] = db.MediaTaskLink.rows;
  check("the pin is kept as a spot on the photo", near(link.pin.x, 0.62, 0.01) && near(link.pin.y, 0.35, 0.01), link.pin);
  check("it shows on that exact spot", pinIsOn("Pin 1", 0.62, 0.35));
  await tap("Zoom in");
  await tap("Zoom in");
  await wait(200);
  check("and stays there when zoomed", pinIsOn("Pin 1", 0.62, 0.35));
  check("the task is on the job", taskOf(link.task_id)?.text === "Repair the damaged corner" && taskOf(link.task_id).stage === "installation", taskOf(link.task_id));
  await tap(document.querySelector("button[aria-label^='Pin 1']"));
  const panel = await until(() => windowWith("Before it can be finished"), "the task window");
  await wait(200);
  check("it can't be finished without its proof", find("Mark done", panel).disabled);
  await tap("Add photos of the finished work");
  await pickExisting(1);
  await until(() => find("Mark done") && !find("Mark done").disabled, "the proof to count");
  await tap("Mark done");
  await until(() => taskOf(link.task_id).completed, "the task to finish");
  await until(() => document.querySelector("button[aria-label^='Pin 1, Done']"), "the finished pin");
  check("with proof it finishes, and the pin shows it", true);
  await press("Escape");
  await wait(400);
  await tap("Tasks");
  await until(() => document.body.textContent.includes("No tasks with photos yet") || find(/^Done/), "the task list");
  await tap(/^Done/);
  await wait(300);
  check("the list has it under Done, with both photos", find(/Repair the damaged corner/)?.querySelectorAll("img").length === 2);
}

async function board(check) {
  const alerts = [];
  window.alert = (text) => alerts.push(text);
  await db.TaskRequirement.create({ work_order_id: JOBS[0].id, task_id: "task_lab_1", rules: { photos: 1 } });
  const row = (text) => [...document.querySelectorAll("p")].find((one) => one.textContent === text)?.closest("[class*='group/task'],[class*='bg-gray-100/50']");
  await until(() => row("Seal the raceway where it meets the brick"), "the board", 20000);
  await until(() => document.querySelector("button[aria-label*='Still needs']"), "what's missing on the card");
  check("the card shows a task that needs proof", true);
  await tap(row("Seal the raceway where it meets the brick").querySelector("button"));
  const panel = await until(() => windowWith("still needs a photo of the finished work"), "the window that says what's missing");
  check("ticking it opens what's missing, not an alert", !alerts.length && !taskOf("task_lab_1").completed, alerts);
  await until(() => find("Let it finish without this", panel), "the exception");
  await tap("Let it finish without this");
  await type(panel.querySelector("#override-reason"), "Customer sent the photo by text");
  await tap("Allow it");
  await until(() => !find("Mark done", panel).disabled, "the exception to count");
  await tap("Mark done");
  await until(() => taskOf("task_lab_1").completed, "the task to finish");
  await until(() => !row("Seal the raceway where it meets the brick"), "the card to catch up");
  check("a manager's exception lets it finish, and the card follows", true);
  const older = () => row("Take down the old banner");
  await tap(find(/^Photos for this task/, older()));
  await until(() => windowWith("Before the work"), "the older task");
  await tap(await until(() => find("Add photos for reference"), "its add button"));
  await pickExisting(2);
  await until(() => find(/^2 photos/, older()), "the count on the card");
  check("photos go on an older task that had no id", taskOf("task_named_1")?.text === "Take down the old banner", taskOf("task_named_1"));
  await press("Escape");
  await wait(400);
  await tap(older().querySelector("button"));
  await until(() => taskOf("task_named_1").completed, "the older task to finish from the card");
  check("and the card can still tick it", !alerts.length, alerts);
}

// Fills the job with tasks in every state, for looking at the screens.
async function dress() {
  const mine = db.MediaAsset.rows.filter((row) => row.work_order_id === JOBS[0].id);
  const put = (task_id, index, role, pin) => db.MediaTaskLink.create({ media_id: mine[index].id, work_order_id: JOBS[0].id, task_id, role, pin });
  await put("task_lab_1", 0, "before", { x: 0.3, y: 0.42 });
  await put("task_lab_2", 0, "before", { x: 0.7, y: 0.3 });
  await put("task_lab_2", 3, "done");
  await put("task_lab_2", 5, "reference");
  await put("task_lab_4", 0, "before", { x: 0.55, y: 0.68 });
  await put("task_lab_4", 2, "done");
  await db.TaskRequirement.create({ work_order_id: JOBS[0].id, task_id: "task_lab_1", rules: { photos: 1 } });
  await db.TaskRequirement.create({ work_order_id: JOBS[0].id, task_id: "task_lab_2", rules: { before: true, photos: 2, note: true, number: { label: "Amp draw", unit: "A" }, tags: [] } });
}
const openList = async () => { await dress(); await photosReady(); await tap("Tasks"); await until(() => find(/Replace the cracked/), "the list"); };

async function marker(check) {
  await photosReady();
  await tap(tiles()[1]);
  await until(photoShown, "the photo");
  await tap("Mark up");
  const board = () => document.querySelector("canvas[aria-label^='Photo with']");
  await until(board, "the editor");
  await wait(700);
  await tap("Adjust photo");
  await tap("Turn right");
  await tap("Flip left to right");
  await press("Escape");
  await wait(300);
  await tap("Numbered marker");
  await drag(board().parentElement, [[0.4, 0.4]]);
  await type(document.querySelector("input[aria-label='Marker note']"), "Loose trim cap");
  await tap("Make it a task");
  const box = await until(() => windowWith("Pin a task here"), "the new task window");
  check("the marker's note becomes the task", box.querySelector("#new-task").value === "Loose trim cap");
  await tap("Add task");
  await until(() => find("Open its task"), "the marker to know its task");
  check("the marker now opens its task", true);
  await tap("Save");
  await until(() => document.querySelector("button[aria-label^='Pin 1']"), "the pin", 15000);
  await wait(300);
  const [link] = db.MediaTaskLink.rows;
  const { document: doc } = db.MediaAnnotation.rows[0];
  const [mark] = doc.objects;
  check("the pin sits on the marker", pinIsOn("Pin 1", mark.cx / doc.width, mark.cy / doc.height), [link.pin, mark.cx / doc.width, mark.cy / doc.height]);
}

// Sending new files from a task, and removing a photo that proves something.
async function proof(check) {
  await openList();
  await tap(find(/Replace the cracked/));
  const panel = await until(() => windowWith("Before it can be finished"), "the task window");
  await tap("Add photos of the finished work");
  const add = await until(() => windowWith("Tags and the description"), "the add window");
  const transfer = new DataTransfer();
  transfer.items.add(await paint("#0f766e", "Fixed"));
  const input = add.querySelector("input[type=file]");
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await until(() => windowWith("2 of 2"), "the new photo to count", 20000);
  const sent = db.MediaAsset.rows.find((row) => row.file_name === "Fixed.jpg");
  check("a photo sent from a task is attached as finished work", db.MediaTaskLink.rows.some((row) => row.media_id === sent.id && row.role === "done" && row.task_id === "task_lab_2"));
  const note = document.querySelector("#task-note");
  await type(note, "Swapped the face and resealed it");
  note.blur();
  await type(document.querySelector("#task-number"), "2.4");
  document.querySelector("#task-number").blur();
  await until(() => find("Mark done") && !find("Mark done").disabled, "the answers to count");
  check("the explanation and reading are saved and count", db.TaskRequirement.rows[1].answers.number === 2.4 && db.TaskRequirement.rows[1].answers.note.startsWith("Swapped"), db.TaskRequirement.rows[1].answers);
  await press("Escape");
  await wait(400);
  await tap("Grid");
  await until(() => tiles().length > 5, "the grid");
  await tap(tiles()[0]);
  await until(photoShown, "the photo");
  await tap(find("More", document.querySelector("[role=dialog]")));
  await tap("Delete");
  const ask = await until(() => document.querySelector("[role=alertdialog]"), "the question");
  check("deleting a photo that's on a task asks first", /attached to/.test(ask.textContent), ask.textContent);
  await tap(find("Cancel", ask));
  await wait(300);
  check("saying no keeps it", db.MediaAsset.rows.every((row) => row.status === "ready"));
  await tap(find("More", document.querySelector("[role=dialog]")));
  await tap("Delete");
  await tap(find("Delete", await until(() => document.querySelector("[role=alertdialog]"), "the question again")));
  await until(() => db.MediaAsset.rows.some((row) => row.status === "deleted"), "the delete");
  check("saying yes deletes it", Boolean(panel));
}

export const SCENARIOS = {
  pins, board, marker, proof,
  attach: async () => { await openList(); await tap("Grid"); await until(() => tiles().length > 5, "the grid"); await tap(tiles()[0]); await until(photoShown, "the photo"); await wait(500); await tap(find("Tasks", document.querySelector("[role=dialog]"))); await tap("Put the photo on a task"); await tap("Existing task"); },
  list: openList,
  panel: async () => { await openList(); await tap(find(/Replace the cracked/)); },
  needs: async () => { await openList(); await tap(find(/Replace the cracked/)); await tap("Change"); },
  pinned: async () => { await dress(); await photosReady(); await tap(tiles()[1]); await wait(300); },
  mine: async () => { await dress(); },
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