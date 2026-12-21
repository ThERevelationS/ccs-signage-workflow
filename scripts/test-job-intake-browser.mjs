// Runs against the real intake and preview components with all external IO stubbed.
// Windows runbook (2026-12-18): JOB_INTAKE_PLAYWRIGHT_PATH must be a file:// ESM
// URL when playwright-core is not a local dep — the machine-global install works:
//   JOB_INTAKE_PLAYWRIGHT_PATH=file:///C:/Users/<user>/AppData/Roaming/npm/node_modules/playwright/index.mjs
// The global 1.65.x matches the installed chromium_headless_shell-1255 browser.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import path from "node:path";
import { build } from "esbuild";

// Fall back automatically to the machine-global playwright install when
// playwright-core is not a local dep, so the suite passes in fleet sweeps
// without env knowledge. JOB_INTAKE_PLAYWRIGHT_PATH still wins when set.
async function importPlaywright() {
  const { pathToFileURL } = await import("node:url");
  const os = await import("node:os");
  const globalPlaywright = pathToFileURL(
    path.join(os.homedir(), "AppData", "Roaming", "npm", "node_modules", "playwright", "index.mjs"),
  ).href;
  const candidates = [
    process.env.JOB_INTAKE_PLAYWRIGHT_PATH,
    "playwright-core",
    globalPlaywright,
  ].filter(Boolean);
  let lastErr;
  for (const spec of candidates) {
    try {
      return await import(spec);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}
const { chromium } = await importPlaywright();
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
    import { useState } from "react";
    import { createRoot } from "react-dom/client";
    import JobIntakeDialog from "./src/components/estimator/experience/ai/JobIntakeDialog.jsx";
    import JobDraftReview from "./src/components/estimator/experience/ai/JobDraftReview.jsx";
    import CustomItemsEstimator from "./src/pages/CustomItemsEstimator.jsx";
    import { MemoryRouter } from "react-router-dom";
    window.calls = [];
    function Fixture() {
      const [open, setOpen] = useState(true);
      const [draft, setDraft] = useState(null);
      return <>
        <button onClick={() => setOpen(true)}>Open intake</button>
        <JobIntakeDialog open={open} onOpenChange={setOpen} estimateId="fixture" customerId="fixture-customer"
          onApprove={async (module, proposal) => {
            window.calls.push({ action: "add", key: module.key });
            if (location.hash === "#conflict") throw Error("Conflicting estimate");
            setDraft({ ...proposal, moduleKey: module.key }); setOpen(false);
          }} />
        {draft?.moduleKey === "custom_items"
          ? <MemoryRouter><CustomItemsEstimator embedded embeddedProjectId="custom-fixture" jobDraft={draft} /></MemoryRouter>
          : draft && <JobDraftReview key={draft.moduleKey} draft={draft} onApply={(edit) => window.calls.push({ action: "apply", edit })} />}
      </>;
    }
    createRoot(document.querySelector("#root")).render(<Fixture />);
  ` },
  bundle: true, write: false, jsx: "automatic",
  alias: { "@": path.resolve("src") },
  plugins: [{
    name: "isolate-estimator-io",
    setup(b) {
      b.onResolve({ filter: /(?:base44Client|EmailGate|fileBridgeClient|staffEntities|builderService|sourceProjectPersistence|builderBridge|StandaloneBuilderRedirect|FieldLabel)$/ }, ({ path }) =>
        ({ path: path.split("/").pop(), namespace: "fixture" }));
      b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
        contents: {
          EmailGate: 'export const getSessionToken = () => "fixture-session";',
          staffEntities: `
            const blank = { id: "custom-fixture", status: "draft", items: [], total_cost: 0, updated_date: "fixture" };
            export const staffEntities = { CustomItemsProject: {
              get: async () => blank,
              update: async (id, payload) => { window.calls.push({ action: "custom-save", id, payload }); return payload; },
            } };
          `,
          builderService: "export const recordBuilderSave = async () => {};",
          sourceProjectPersistence: "export const preflightBuilderSourceMutation = async () => {};",
          builderBridge: "export const useBuilderBridge = () => ({ bridged: false });",
          StandaloneBuilderRedirect: "export const withStandaloneBuilderRedirect = (Component) => Component;",
          FieldLabel: "export default function FieldLabel({children}) { return children; }",
          base44Client: `
            export const base44 = {
              integrations: { Core: { UploadFile: async ({file}) => {
                window.calls.push({ action: 'upload', name: file.name });
                return {file_url:'https://fixture.invalid/site.png'};
              } } },
              functions: { invoke: async (name, payload) => {
                if (name === 'estimatorPriceEvidenceAction' && payload.action === 'search_inventory') {
                  window.calls.push(payload);
                  return {data:{success:true,evidence:[{
                    source_type:'inventory_record', inventory_entity:'SignPartsSuppliesInventory', inventory_part_id:'crate',
                    item_description:'Protective crate', url:'/MasterInventory?src=sign_parts_supplies',
                    unit_cost_cents:1250, unit_label:'ea', currency:'USD', verification_status:'verified',
                    quoted_text:'Protective crate: $12.50 per ea', checked_at:'2026-01-15T12:00:00Z'
                  }]}};
                }
                if (name !== 'estimatorDesignAction') throw Error('Unexpected function');
                window.calls.push(payload);
                return { data: { ok: true, result: payload.action === 'job_brief'
                  ? { brief: {observations:['Wall on site'], facts:['New sign'], unknowns:['Pole height'], questions:['Pole height?']} }
                  : {products:[
                      {module_key:'foundation',label:'Sign footing',draft:{items:[{foundation_type:'spread_foot',length_inches:48,width_inches:48,depth_inches:36,price:42}]}},
                      {module_key:'channel_letters',label:'Storefront letters',draft:{}},
                      {module_key:'channel_letters',label:'Install customer letters',draft:{project_scope:'install_only',interview:{
                        letter_text:'TEST',letter_count:4,letter_height_inches:36,letter_type:'channel_flush_mounted',
                        illumination:'front_lit',installation_type:'flush_mount',mounting_substrate:'concrete',
                        electrical_access:'accessible_unverified',install_environment:'exterior',installation_height_feet:18,
                        wall_construction:false,poor_site_access:false,after_hours:false,parapet_routing:'none',
                      }}},
                      {module_key:'vinyl',label:'Door vinyl',draft:{parts:[{width_inches:24,height_inches:18,quantity:2,vinyl_id:'spoof'}]}},
                      {module_key:'maintenance',label:'Wash monument',draft:{install_environment:'exterior',items:[{
                        sign_type:'monument_sign',size:'cab_small',qty:1,installation_height_feet:0,actions:['clean'],materials:['spoof']
                      }]}},
                      {module_key:'painting',label:'Paint blue panels',draft:{items:[{
                        item_type:'panel',length:48,width:24,thickness:'1/2',quantity:2,paint_sides:'both_sides',paint_colors:['Blue'],base_supplies_cost:900
                      }]}},
                      {module_key:'cnc',label:'Route plywood panels',draft:{items:[{
                        item_type:'panel',perimeter_only:true,length:24,width:12,quantity:2,material_type:'Plywood',material_thickness:'3/4',cut_speed_ipm:99
                      }]}},
                      {module_key:'laser',label:'Cut acrylic panels',draft:{items:[{
                        item_type:'panel',perimeter_only:true,length:24,width:12,quantity:2,material_type:'Acrylic',material_thickness:'1/4',cut_speed_ipm:99
                      }]}},
                      {module_key:'metal',label:'Fabricate sign frames',draft:{items:[{
                        item_type:'frame_assembly',quantity:3,description:'Sign frames',material_length_ft:24,fabrication_hours:9,welding_hours:6,supplies_cost:40
                      }]}},
                      {module_key:'brick_stone',label:'Masonry sign base',draft:{
                        base_type:'hollow_rectangular',bricks_along_length:8,bricks_along_width:4,courses_high:6,layers:2,selected_material_id:'spoof'
                      }},
                      {module_key:'brick_stone',label:'Solid masonry base',draft:{base_type:'solid'}},
                      {module_key:'custom_items',label:'Custom crating',draft:{items:[{
                        description:'Protective crate',quantity:2,item_type:'shipping',item_total_cost:999
                      }]}},
                      {module_key:'permitting',label:'Permit required',draft:{offices:[{
                        jurisdiction:'Example City',office_name:'Planning Desk',fee:999,office_id:'fake'
                      }]}},
                    ],rejected_products:[{module_key:'phantom'}],questions_remaining:['Mounting method?']} } };
              } }
            };`,
          fileBridgeClient: `
            export async function fbCall(action) {
              window.calls.push({ action });
              if (action === "get_customer_files") return {
                ok:true, links:[{link:{root_key:'server',folder_path:'linked'},files:[{ext:'jpg',name:'server.jpg',size:42,path:'linked/server.jpg'}]}]
              };
              if (action === "queue_fetch") return {command_id:'mock-delivery'};
              throw Error('Unexpected FileBridge action');
            }
            export async function waitForCommand() {
              return location.hash === "#restricted"
                ? {status:'completed',result:{secure_download:true,bytes:42}}
                : {status:'completed',result:{file_url:'https://fixture.invalid/server.jpg',bytes:42}};
            }`,
        }[path],
      }));
    },
  }],
});
const server = createServer((req, res) => {
  if (req.url === "/fixture.js") {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(bundle.outputFiles[0].text);
  }
  res.setHeader("Content-Type", "text/html");
  res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.JOB_INTAKE_CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  const actions = () => page.evaluate(() => window.calls.map(({ action }) => action));

  await page.goto(origin);
  assert.equal(await page.getByRole("button", { name: "Analyze job" }).isDisabled(), true);
  await page.locator("input[type=file]").setInputFiles({ name: "site.png", mimeType: "image/png", buffer: Buffer.from("mock photo") });
  await click("Browse FileBridge photos");
  await click("server.jpg (linked)");
  await click("Analyze job");
  await page.getByLabel("Pole height?", { exact: true }).fill("20 feet");
  await click("Draft product plan");
  // X5 answer loop: adapter-blocking questions merge ahead of the model's
  // questions_remaining, and the empty Storefront-letters draft fills the 8-cap —
  // "Mounting method?" never renders in this flow. Answer the rendered blocking
  // questions positionally; exact order+values are asserted on the wire below.
  const blockingAnswers = ["install only", "TEST", "4", "36", "channel", "front lit", "flush mount", "concrete"];
  const answerBoxes = page.locator("label textarea");
  assert.equal(await answerBoxes.count(), 8, "eight blocking questions render");
  for (let i = 0; i < blockingAnswers.length; i++) await answerBoxes.nth(i).fill(blockingAnswers[i]);
  await click("Revise plan with answers");
  const footing = page.locator("article").filter({ hasText: "Sign footing" });
  await footing.getByText("Quantity").waitFor();
  assert.equal(await page.locator("article").filter({ hasText: "Storefront letters" }).getByRole("button", { name: "Approve and open builder" }).isDisabled(), true);
  await page.getByText("phantom: unknown module").waitFor();
  const calls = await page.evaluate(() => window.calls);
  assert.deepEqual(calls.map(({ action }) => action), ["get_customer_files", "upload", "queue_fetch", "job_brief", "job_plan", "job_plan"]);
  assert.deepEqual(calls[3].file_urls, ["https://fixture.invalid/site.png", "https://fixture.invalid/server.jpg"]);
  assert.equal(calls[3].estimate_id, "fixture");
  assert.equal(calls[3].session_token, "fixture-session");
  assert.deepEqual(calls[5].input.answers.map(({ answer }) => answer), ["20 feet", ...blockingAnswers]);
  assert.equal(calls[5].file_urls, undefined);
  await footing.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal((await actions()).at(-1), "add");
  await click("Apply as unsaved edits");
  await page.getByText("Draft applied to the builder.", { exact: false }).waitFor();
  assert.equal(await page.getByRole("button", { name: "Apply as unsaved edits" }).isDisabled(), true);
  await click("Open intake");
  await page.getByText("Product added.", { exact: false }).waitFor();
  assert.deepEqual((await actions()).slice(-2), ["add", "apply"]);
  const install = page.locator("article").filter({ hasText: "Install customer letters" });
  await install.getByText("Installation only (customer supplies letters)").waitFor();
  await install.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "channel_letters");
  await click("Apply as unsaved edits");
  const channelEdit = await page.evaluate(() => window.calls.at(-1).edit);
  assert.equal(channelEdit.project_scope, "install_only");
  assert.equal(channelEdit.items[0].letter_size, "large");
  assert.equal(channelEdit.letter_purchases, undefined);
  await click("Open intake");
  const vinyl = page.locator("article").filter({ hasText: "Door vinyl" });
  await vinyl.getByText("Finished width (in)").waitFor();
  await vinyl.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "vinyl");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit.items[0]), {
    description: "", width_inches: 24, height_inches: 18, quantity: 2, bleed_inches: 0, allow_rotation: false,
  });

  await click("Open intake");
  const maintenance = page.locator("article").filter({ hasText: "Wash monument" });
  await maintenance.getByText("Small Cabinet", { exact: false }).waitFor();
  await maintenance.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "maintenance");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), {
    install_environment: "exterior", items: [{
      description: "", sign_type: "monument_sign", size: "cab_small", qty: 1, installation_height_feet: 0, actions: ["clean"],
    }],
  });

  await click("Open intake");
  const painting = page.locator("article").filter({ hasText: "Paint blue panels" });
  await painting.getByText("Both faces + edges", { exact: true }).waitFor();
  await painting.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "painting");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), { items: [{
    item_type: "panel", description: "", length: 48, width: 24, thickness: "1/2",
    quantity: 2, paint_sides: "both_sides", paint_colors: ["Blue"],
  }] });

  await click("Open intake");
  const cnc = page.locator("article").filter({ hasText: "Route plywood panels" });
  await cnc.getByText("Rectangular perimeter cut only", { exact: true }).waitFor();
  await cnc.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "cnc");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), { items: [{
    item_type: "panel", description: "", length: 24, width: 12, quantity: 2,
    material_type: "Plywood", material_thickness: "3/4",
  }] });

  await click("Open intake");
  const laser = page.locator("article").filter({ hasText: "Cut acrylic panels" });
  await laser.getByText("Laser perimeter cut only", { exact: true }).waitFor();
  await laser.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "laser");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), { items: [{
    item_type: "panel", description: "", length: 24, width: 12, quantity: 2,
    material_type: "Acrylic", material_thickness: "1/4",
  }] });

  await click("Open intake");
  const metal = page.locator("article").filter({ hasText: "Fabricate sign frames" });
  await metal.getByText("frame assembly", { exact: true }).waitFor();
  await metal.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "metal");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), { items: [{
    item_type: "frame_assembly", description: "Sign frames", quantity: 3, material_length_ft: 24,
  }] });

  await click("Open intake");
  const masonry = page.locator("article").filter({ hasText: "Masonry sign base" });
  await masonry.getByText("Courses high", { exact: true }).waitFor();
  assert.equal(await page.locator("article").filter({ hasText: "Solid masonry base" })
    .getByRole("button", { name: "Approve and open builder" }).isDisabled(), true);
  await masonry.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "brick_stone");
  await click("Apply as unsaved edits");
  assert.deepEqual(await page.evaluate(() => window.calls.at(-1).edit), {
    bricks_along_length: 8, bricks_along_width: 4, courses_high: 6, layers: 2,
  });
  assert.equal(await page.getByRole("button", { name: "Apply as unsaved edits" }).isDisabled(), true);

  await click("Open intake");
  const custom = page.locator("article").filter({ hasText: "Custom crating" });
  await custom.getByText("Protective crate", { exact: true }).waitFor();
  await custom.getByRole("button", { name: "Approve and open builder" }).click();
  await page.getByRole("heading", { name: "Review the job intake draft" }).waitFor();
  assert.equal(await page.evaluate(() => window.calls.at(-1).key), "custom_items");
  await click("Apply as unsaved edits");
  const cost = page.locator('input[step="0.01"]');
  assert.equal(await cost.inputValue(), "");
  await page.getByText("Section total: Not priced").waitFor();
  await click("Save section");
  assert.ok(!(await actions()).includes("custom-save"));
  await cost.fill("0");
  page.once("dialog", (dialog) => dialog.dismiss());
  await click("Save section");
  await page.waitForFunction(() => window.calls.some(({ action }) => action === "custom-save"));
  assert.deepEqual(await page.evaluate(() => window.calls.find(({ action }) => action === "custom-save").payload.items), [
    { description: "Protective crate", quantity: 2, item_type: "shipping", unit: "item", item_total_cost: 0 },
  ]);
  await page.getByText("Check price evidence", { exact: true }).click();
  await click("Search inventory");
  await page.getByRole("checkbox", { name: /include \$12\.50/ }).check();
  assert.equal(await cost.inputValue(), "0");
  await click("Use this price");
  assert.equal(await cost.inputValue(), "25");
  assert.equal(await page.evaluate(() => window.calls.filter(({ action }) => action === "custom-save").length), 1);
  page.once("dialog", (dialog) => dialog.dismiss());
  await click("Save section");
  await page.waitForFunction(() => window.calls.filter(({ action }) => action === "custom-save").length === 2);
  const pricedLine = await page.evaluate(() => window.calls.filter(({ action }) => action === "custom-save").at(-1).payload.items[0]);
  assert.equal(pricedLine.item_total_cost, 25);
  assert.equal(pricedLine.price_evidence[0].unit_cost_cents, 1250);
  await page.getByText("Evidence for this line cost (1)").click();
  await page.getByText("SignPartsSuppliesInventory / crate", { exact: true }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Open inventory category" }).getAttribute("href"), "/MasterInventory?src=sign_parts_supplies");

  await click("Open intake");
  const permitting = page.locator("article").filter({ hasText: "Permitting office suggestions" });
  await permitting.getByText("Planning Desk", { exact: true }).waitFor();
  await permitting.getByText("Example City", { exact: true }).waitFor();
  assert.equal(await permitting.getByRole("button").count(), 0);
  assert.equal(await permitting.getByText("Permit required").count(), 0);
  assert.equal(await permitting.getByText("999").count(), 0);
  assert.ok(await page.evaluate(() => !window.calls.some(({ key }) => key === "permitting")));

  await page.goto(`${origin}/?case=restricted#restricted`);
  await click("Browse FileBridge photos");
  await click("server.jpg (linked)");
  await click("Analyze job");
  await page.getByRole("alert").filter({ hasText: "restricted and cannot be sent" }).waitFor();
  assert.deepEqual(await actions(), ["get_customer_files", "queue_fetch"]);

  await page.goto(`${origin}/?case=conflict#conflict`);
  await page.getByLabel("Job description").fill("Customer request");
  await click("Analyze job");
  await click("Draft product plan");
  await footing.getByRole("button", { name: "Approve and open builder" }).click();
  await footing.getByRole("alert").filter({ hasText: "Resume Product Add" }).waitFor();
  assert.equal(await footing.getByRole("button", { name: "Approve and open builder" }).count(), 0);
  assert.deepEqual(await actions(), ["job_brief", "job_plan", "add"]);
  assert.deepEqual(errors, []);
  console.log("PASS mocked mobile intake, read-only permitting suggestions, unpriced save guard, restricted photo refusal, and add recovery.");
} finally {
  await browser?.close();
  server.close();
}
