import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { explainEstimateNumber } from "../base44/shared/estimateNumberExplanation.mjs";
import { builderCostBreakdown } from "../src/components/estimator/experience/builderCostBreakdown.js";

const rows = [{ category: "machine", label: "Machine", amount: 10.19 }, { category: "labor", label: "Labor", amount: 20 }];
assert.deepEqual(builderCostBreakdown(30.19, rows), rows);
assert.equal(builderCostBreakdown(null, rows), null);
assert.equal(builderCostBreakdown(30, rows), null);
assert.equal(builderCostBreakdown(0, [{ amount: null }]), null);
assert.ok(builderCostBreakdown(0, [{ amount: 0 }]));
const result = await explainEstimateNumber(async (prompt, schema, files, web) => {
  assert.match(prompt, /machine, labor/);
  assert.doesNotMatch(prompt, /custom items|channel letters/i);
  assert.doesNotMatch(prompt, /30\.19|private/);
  assert.deepEqual(files, []);
  assert.equal(web, false);
  return { explanation: "The shop combines machine time and labor costs.", price: 99 };
}, "cnc", { categories: ["machine", "labor"], total: 30.19, label: "private" });
assert.deepEqual(result, { explanation: "The shop combines machine time and labor costs." });
await assert.rejects(explainEstimateNumber(async () => ({ explanation: "It costs $100." }), "cnc", { categories: ["machine", "labor"] }));
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "laser", { categories: ["machine", "labor"] }), { status: 400 });

const channelCategories = ["letters", "labor", "materials", "supplies", "equipment", "personnel", "travel", "markup"];
await explainEstimateNumber(async (prompt) => {
  assert.match(prompt, /crew pricing replaces flat-rate install labor/);
  assert.match(prompt, /never say a category is present on this job/);
  assert.doesNotMatch(prompt, /custom items/i);
  return { explanation: "The builder uses the crew cost when crew pricing replaces flat-rate labor." };
}, "channel_letters", { categories: channelCategories });
await explainEstimateNumber(async (prompt) => {
  assert.match(prompt, /line cost means an already extended cost/);
  assert.doesNotMatch(prompt, /channel letters/i);
  return { explanation: "The builder adds each extended line cost." };
}, "custom_items", { categories: ["line_cost"] });
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "channel_letters", {
  categories: [...channelCategories.slice(0, -1), "labor"],
}), { status: 400 });
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "permitting", {
  categories: ["jurisdiction_fees"],
}), { status: 400 });

// added_parts is the one optional extra category (2026-12-15): accepted when
// present, included in the prompt vocabulary, and never a substitute for a
// required module category.
await explainEstimateNumber(async (prompt) => {
  assert.match(prompt, /machine, labor, added_parts/);
  assert.match(prompt, /manual one-off parts priced outside the calculator/);
  return { explanation: "The shop combines machine time, labor and any manual additions." };
}, "cnc", { categories: ["machine", "labor", "added_parts"] });
// Without parts the prompt carries no parts vocabulary.
await explainEstimateNumber(async (prompt) => {
  assert.doesNotMatch(prompt, /added_parts|one-off parts/);
  return { explanation: "The shop combines machine time and labor costs." };
}, "cnc", { categories: ["machine", "labor"] });
// Unknown extras, duplicates and substituted required categories still fail closed.
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "cnc", {
  categories: ["machine", "labor", "added_parts", "whatever"],
}), { status: 400 });
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "cnc", {
  categories: ["machine", "labor", "labor", "added_parts"],
}), { status: 400 });
await assert.rejects(explainEstimateNumber(() => assert.fail("Must not call AI"), "cnc", {
  categories: ["machine", "added_parts"],
}), { status: 400 });

if (process.argv.includes("--browser")) {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { useContext, useState } from "react";
      import { createRoot } from "react-dom/client";
      import { BuilderBridgeContext, BuilderBridgeProvider, useBuilderBridge } from "./src/components/estimator/experience/builderBridge.jsx";
      import Explain from "./src/components/estimator/experience/ai/ExplainBuilderNumber.jsx";
      function Producer() {
        const [live, setLive] = useState(true);
        useBuilderBridge({ total: 30.19, costBreakdown: live ? ${JSON.stringify(rows)} : null });
        return <button onClick={() => setLive(false)}>Hold pricing</button>;
      }
      function Frame() {
        const { actions } = useContext(BuilderBridgeContext);
        return actions?.costBreakdown && <Explain moduleKey="cnc" total={actions.total} totalLabel={actions.totalLabel} rows={actions.costBreakdown} />;
      }
      window.calls = [];
      createRoot(document.querySelector("#root")).render(<BuilderBridgeProvider><Frame /><Producer /></BuilderBridgeProvider>);
    ` },
    bundle: true, write: false, jsx: "automatic",
    plugins: [{
      name: "mock-dependencies",
      setup(b) {
        b.onResolve({ filter: /(?:aiGatewayClient|aioPricing)$/ }, ({ path }) => ({ path, namespace: "mock" }));
        b.onLoad({ filter: /aioPricing$/, namespace: "mock" }, () => ({ contents: `export const money = (value) => "$" + value.toFixed(2);` }));
        b.onLoad({ filter: /aiGatewayClient$/, namespace: "mock" }, () => ({ contents: `
          export const estimatorAiErrorMessage = (error) => error.message;
          export const invokeEstimatorAiAction = async (input) => {
            window.calls.push(input);
            return { result: ${JSON.stringify(result)} };
          };` }));
      },
    }],
  });
  const server = createServer((req, res) => {
    const script = req.url === "/fixture.js";
    res.setHeader("content-type", script ? "text/javascript" : "text/html");
    res.end(script ? bundle.outputFiles[0].text : '<div id="root"></div><script src="/fixture.js"></script>');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.JOB_INTAKE_CHROMIUM });
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(origin);
    const panel = page.getByText("Explain this number", { exact: true });
    await panel.click();
    await page.getByText("$30.19", { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    await page.getByRole("button", { name: "Explain with AI" }).click();
    await page.getByRole("status").waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls), [{
      action: "explain_estimate_number", module_key: "cnc", input: { categories: ["machine", "labor"] },
    }]);
    await page.getByRole("button", { name: "Hold pricing" }).click();
    await panel.waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
}
console.log("PASS estimate number explanation");
