import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { draftQuoteScope } from "../base44/shared/quoteScopeDraft.mjs";

const products = [{ label: "Storefront letters", scope: "Supply face-lit letters only.", price: 900 }];
const result = await draftQuoteScope(async (prompt, schema, files, web) => {
  assert.match(prompt, /Supply face-lit letters only/);
  assert.doesNotMatch(prompt, /900|private-note/);
  assert.deepEqual(Object.keys(schema.properties), ["quote_intro_text", "scope_inclusions", "scope_exclusions"]);
  assert.deepEqual(files, []);
  assert.equal(web, false);
  return { quote_intro_text: "Supply face-lit storefront letters.", scope_inclusions: "Face-lit letters",
    scope_exclusions: "Installation: $900", notes: "ignored" };
}, { products, current: { notes: "private-note" } });
assert.deepEqual(result.draft, { quote_intro_text: "Supply face-lit storefront letters.", scope_inclusions: "Face-lit letters" });
await assert.rejects(draftQuoteScope(() => assert.fail("Must not call AI"), { products, partial: true }), { status: 400 });

if (process.argv.includes("--browser")) {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import Writer from "./src/components/estimator/experience/ai/QuoteScopeWriter.jsx";
      function Fixture() {
        const [estimate, set] = useState({ id: "fixture", quote_intro_text: "Original intro", scope_exclusions: "Existing exclusions",
          line_items: [{ client_product_name: "Storefront letters", customer_description: "Supply face-lit letters only.", product_notes: "private-note" }] });
        return <><button onClick={() => set({...estimate, quote_intro_text:"Edited elsewhere"})}>Edit existing intro</button>
          <Writer estimate={estimate} onApply={(patch) => { window.patches.push(patch); set({...estimate, ...patch}); }} /></>;
      }
      window.patches = [];
      window.calls = [];
      createRoot(document.querySelector("#root")).render(<Fixture />);
    ` },
    bundle: true, write: false, jsx: "automatic",
    plugins: [{
      name: "mock-gateway",
      setup(b) {
        b.onResolve({ filter: /aiGatewayClient$/ }, () => ({ path: "gateway", namespace: "mock" }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ contents: `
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
    await page.route("**/*", (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(origin);
    const draft = page.getByRole("button", { name: "Draft quote scope with AI" });
    const apply = page.getByRole("button", { name: "Apply selected as unsaved edits" });
    await draft.click();
    await page.getByText("Original intro", { exact: true }).waitFor();
    assert.equal(await apply.isDisabled(), true);
    await page.getByRole("checkbox", { name: "Replace Quote intro" }).check();
    await page.getByRole("button", { name: "Edit existing intro" }).click();
    await page.getByText("Products or quote copy changed.", { exact: false }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.patches), []);
    await draft.click();
    await page.getByRole("checkbox", { name: "Replace Inclusions" }).check();
    await apply.click();
    assert.deepEqual(await page.evaluate(() => window.patches), [{ scope_inclusions: "Face-lit letters" }]);
    assert.doesNotMatch(JSON.stringify(await page.evaluate(() => window.calls)), /private-note/);
  } finally {
    await browser?.close();
    server.close();
  }
}
console.log("PASS quote scope draft");
