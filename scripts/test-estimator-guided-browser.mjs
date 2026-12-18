import assert from "node:assert/strict";
import { resolve } from "node:path";
import { build } from "esbuild";
import { explainEstimateNumber } from "../base44/shared/estimateNumberExplanation.mjs";
import { calculateFrames } from "./estimator-guided-fixtures.mjs";

const fixtures = await calculateFrames();
const categoriesFor = rows => [...new Set(rows.map(row => row.category))];
for (const [key, { issues, held, current, blocked }] of Object.entries(fixtures)) {
  assert.deepEqual(issues, [], `${key} pricing issues: ${issues.join(", ")}`);
  assert.equal(held, false, key);
  assert.equal(blocked, null, `${key} exposed held pricing`);
  assert.ok(current.total > 0 && current.costBreakdown?.length, `${key} missing current breakdown`);
  const sum = current.costBreakdown.reduce((value, row) => value + row.amount, 0);
  assert.ok(Math.abs(sum - current.total) < 0.000001, `${key} does not reconcile`);
  const categories = categoriesFor(current.costBreakdown);
  await explainEstimateNumber(async () => ({ explanation: "Test only." }), key, { categories });
}
assert.equal(fixtures.foundation.current.total, 220, "Two rental days plus one delivery");
assert.equal(fixtures.custom_items.current.total, 37.25, "Line costs already include quantity");
const crew = fixtures.channel_letters.current.costBreakdown;
assert.equal(crew.find(row => row.category === "personnel").amount, 520);
assert.equal(crew.find(row => row.category === "labor").amount, 0);
assert.equal(Object.keys(fixtures).length, 10);
if (!process.argv.includes("--browser")) {
  console.log("PASS ten calculator-backed breakdowns and category contracts (use --browser for UI)");
} else {
  await runBrowser();
}

async function runBrowser() {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const mocks = {
    inventorySources: `export const INVENTORY_SOURCES = [{ key: "sign_hardware", label: "Hardware" }];`,
    WorkspacePreferencesProvider: `export const useWorkspacePreferences = () => ({
      prefs: { estimator: { mode: window.mode } }, loaded: true
    });`,
    EmailGate: `export const getSessionUser = () => ({}); export const getSessionToken = () => "fixture";`,
    base44Client: `export const base44 = { functions: { invoke: (...args) => window.request(...args) } }; export const isRetryableFunction = () => false;`,
    aiGatewayClient: `export const estimatorAiErrorMessage = e => e.message;
      export const invokeEstimatorAiAction = payload => window.explain(payload);`,
  };
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { createRoot } from "react-dom/client";
      import { MemoryRouter } from "react-router-dom";
      import BuilderFrame from "@/components/estimator/experience/BuilderFrame";
      import { BuilderBridgeProvider, useBuilderBridge } from "@/components/estimator/experience/builderBridge";
      import { builderCostBreakdown } from "@/components/estimator/experience/builderCostBreakdown";
      import { PartInventoryRequest, InventoryPartRequestActions } from "@/components/estimator/parts/InventoryPartRequests";
      const root = createRoot(document.querySelector("#root"));
      function Producer({ rows, total, totalLabel }) {
        useBuilderBridge({ total, totalLabel, costBreakdown: builderCostBreakdown(total, rows) });
        return null;
      }
      window.frame = (key, current, mode, state) => {
        window.mode = mode;
        const total = state === "held" ? null : state === "mismatch" ? current.total + 1 : current.total;
        root.render(<BuilderBridgeProvider key={key}>
          <BuilderFrame line={{ module_key: key, project_name: "Private project" }} />
          <Producer rows={current.costBreakdown} total={total} totalLabel={current.totalLabel} />
          <span data-mode={mode} data-state={state} />
        </BuilderBridgeProvider>);
      };
      window.part = (id, readOnly = false) => root.render(<MemoryRouter>
        <PartInventoryRequest estimateId="zz" readOnly={readOnly} part={{
          id, part_name: "ZZ Bracket", unit: "each", frozen_unit_cost: 12.01, inventory_link_state: "manual",
          builder_data: { catalog_category: "sign_hardware" }, price_evidence: [{ quoted_text: "Private quote" }]
        }} />
        <InventoryPartRequestActions />
      </MemoryRouter>);
    ` },
    alias: { "@": resolve("src") }, bundle: true, write: false, jsx: "automatic",
    plugins: [{ name: "isolated-estimator", setup(b) {
      b.onResolve({ filter: new RegExp("/(" + Object.keys(mocks).join("|") + ")$") },
        ({ path }) => ({ path: path.split("/").at(-1), namespace: "mock" }));
      b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path }) => ({ contents: mocks[path] }));
    } }],
  });
  const browser = await chromium.launch({ executablePath: process.env.JOB_INTAKE_CHROMIUM });
  try {
    const page = await browser.newPage({ locale: "en-US", viewport: { width: 390, height: 760 } });
    page.setDefaultTimeout(4000);
    const errors = [], calls = [], requests = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", route => route.request().url() === "https://fixture.invalid/"
      ? route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' }) : route.abort());
    await page.exposeFunction("explain", async payload => {
      calls.push(payload);
      const result = await explainEstimateNumber(async (prompt, schema, files, web) => {
        assert.deepEqual(files, []);
        assert.equal(web, false);
        assert.doesNotMatch(prompt, /Private|37\.25/);
        return { explanation: "The builder combines applicable costs." };
      }, payload.module_key, payload.input);
      return { result };
    });
    let pending = null;
    await page.exposeFunction("request", (name, input) => {
      assert.equal(name, "inventoryPartRequestAction");
      requests.push(input);
      if (input.action === "list_mine") return { ok: true, requests: pending ? [pending] : [] };
      if (input.action === "submit") {
        if (!pending) {
          pending = { id: "req", status: "pending", proposed: { name: "ZZ Bracket", target_source_key: "sign_hardware" } };
          throw Error("Lost response");
        }
        return { ok: true, reused: true, request: pending, duplicate_scan_complete: false };
      }
      assert.equal(input.action, "withdraw");
      assert.equal(input.id, pending.id);
      return { ok: true, request: { ...pending, status: "withdrawn" } };
    });
    await page.goto("https://fixture.invalid/");
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const button = name => page.getByRole("button", { name, exact: true });
    const panel = page.getByText("Explain this number", { exact: true });
    const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
    for (const [key, { current }] of Object.entries(fixtures)) {
      const rows = current.costBreakdown;
      const categories = categoriesFor(rows);
      const frame = async (mode, state) => {
        await page.evaluate(args => window.frame(...args), [key, current, mode, state]);
        await page.locator(`[data-mode="${mode}"][data-state="${state}"]`).waitFor({ state: "attached" });
      };
      const before = calls.length;
      await frame("pro", "current");
      await page.getByText(dollars.format(current.total), { exact: true }).waitFor();
      assert.equal(await panel.count(), 0);
      await frame("guided", "current");
      await panel.click();
      await page.locator("dl").waitFor();
      assert.deepEqual(await page.locator("dt").allTextContents(), [...rows.map(r => r.label), current.totalLabel || "Builder cost"]);
      assert.deepEqual(await page.locator("dd").allTextContents(), [...rows.map(r => dollars.format(r.amount)), dollars.format(current.total)]);
      assert.equal(calls.length, before);
      await button("Explain with AI").click();
      await page.getByText(/AI explanation:/).waitFor();
      assert.deepEqual(calls.slice(before), [{ action: "explain_estimate_number", module_key: key, input: { categories } }]);
      assert.ok(await button("Explain with AI").isDisabled());
      await frame("guided", "mismatch");
      await panel.waitFor({ state: "detached" });
      await frame("guided", "current");
      await panel.click();
      await button("Explain with AI").waitFor();
      assert.equal(await page.getByText(/AI explanation:/).count(), 0);
      await frame("guided", "held");
      await panel.waitFor({ state: "detached" });
    }
    assert.equal(calls.length, 10);
    await page.evaluate(() => window.part("part", true));
    await button("My requests").waitFor();
    await page.getByText(/Checking request/).waitFor({ state: "detached" });
    const menu = button("Inventory request actions");
    assert.equal(await menu.count(), 0);
    await page.evaluate(() => window.part("part"));
    await menu.click();
    await page.getByRole("menuitem").click();
    await page.getByText(/Uses the saved Part/).waitFor();
    await button("Submit request").click();
    await button("Retry submission").click();
    await page.getByText("Existing request found.").waitFor();
    await page.getByText("The duplicate scan was incomplete.").waitFor();
    const submits = requests.filter(r => r.action === "submit");
    assert.equal(submits.length, 2);
    assert.deepEqual(submits[0], submits[1]);
    assert.ok(submits[0].request_id);
    assert.deepEqual(submits[0], { action: "submit", request_id: submits[0].request_id,
      source_builder_part_id: "part", estimate_id: "zz", session_token: "fixture" });
    await button("Done").click();
    assert.equal(await menu.count(), 0);
    await button("My requests").click();
    await button("Withdraw request").click();
    await button("Cancel").click();
    assert.equal(requests.filter(r => r.action === "withdraw").length, 0);
    await button("Withdraw request").click();
    await button("Confirm withdrawal").click();
    await page.getByText("Withdrawn", { exact: true }).waitFor();
    assert.equal(requests.filter(r => r.action === "withdraw").length, 1);
    assert.deepEqual(errors, []);
    console.log("PASS ten Guided frames, Pro/held/mismatch suppression, linked request retry and withdrawal");
  } finally {
    await browser.close();
  }
}
