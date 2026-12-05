import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { estimateScopeReviewInput, reviewEstimateScope } from "../base44/shared/estimateScopeReview.mjs";

const product = { module_key: "channel_letters", client_product_name: "Storefront letters", customer_description: "Illuminated letters",
  customer_price: 900, product_notes: "private-note", project_id: "private-record" };
const input = estimateScopeReviewInput({ fulfillment_method: "installation", client_name: "private-customer", site_address: "private-address",
  line_items: [product, { ...product, include_in_customer: false, client_product_name: "private-product" }] });
assert.deepEqual(input.products, [{ module: "channel_letters", label: "Storefront letters", scope: "Illuminated letters" }]);
assert.equal(estimateScopeReviewInput({ line_items: Array(41).fill(product) }).partial, true);
await assert.rejects(reviewEstimateScope(() => assert.fail("No model call expected"), { products: [] }), { status: 400 });
const result = await reviewEstimateScope(async (prompt, schema, files, web) => {
  assert.match(prompt, /Illuminated letters/);
  assert.doesNotMatch(prompt, /private-|900/);
  assert.ok(schema.properties.findings.items.properties.check.enum.includes("electrical_scope"));
  assert.deepEqual(files, []);
  assert.equal(web, false);
  return { findings: [
    { check: "electrical_scope", ref: 1, price: 999, url: "untrusted" },
    { check: "electrical_scope", ref: 1 }, { check: "conflicting_scope", ref: 0 },
    { check: "__proto__", ref: 0 }, { check: "foundation_scope", ref: 2 }, { check: "install_scope", ref: "1" },
  ] };
}, input);
assert.deepEqual(result, { findings: [{ check: "electrical_scope", ref: 1 }, { check: "conflicting_scope", ref: 0 }], partial: false });
await assert.rejects(reviewEstimateScope(async () => ({}), input), /did not return findings/);

if (process.argv.includes("--browser")) {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { createRoot } from "react-dom/client";
      import Review from "./src/components/estimator/experience/ai/EstimateScopeReview.jsx";
      window.calls = [];
      createRoot(document.querySelector("#root")).render(<Review
        estimate={${JSON.stringify({ id: "fixture", line_items: [product] })}}
        readiness={{ items: [] }} onFix={(fix) => window.calls.push(fix)} />);
    ` },
    bundle: true, write: false, jsx: "automatic",
    plugins: [{
      name: "mock-gateway",
      setup(b) {
        b.onResolve({ filter: /aiGatewayClient$/ }, () => ({ path: "gateway", namespace: "mock" }));
        b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ contents: `
          export const estimatorAiErrorMessage = (err) => err.message;
          export const invokeEstimatorAiAction = async (payload) => {
            window.calls.push(payload);
            return { result: ${JSON.stringify(result)} };
          };
        ` }));
      },
    }],
  });
  const server = createServer((req, res) => {
    if (req.url === "/fixture.js") {
      res.setHeader("content-type", "text/javascript");
      res.end(bundle.outputFiles[0].text);
    } else {
      res.setHeader("content-type", "text/html");
      res.end('<div id="root"></div><script src="/fixture.js"></script>');
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.JOB_INTAKE_CHROMIUM });
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.route("**/*", (route) => route.request().url().startsWith(`${origin}/`) ? route.continue() : route.abort());
    await page.goto(origin);
    await page.getByRole("heading", { name: "Check my estimate" }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    await page.getByRole("button", { name: "Check scope with AI" }).click();
    await page.getByText("Storefront letters:", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Review Products & Parts" }).click();
    await page.getByRole("button", { name: "Review quote scope" }).click();
    const [request, ...fixes] = await page.evaluate(() => window.calls);
    assert.equal(request.action, "estimate_review");
    assert.equal(request.file_urls, undefined);
    assert.doesNotMatch(JSON.stringify(request), /private-|900/);
    assert.deepEqual(fixes, [{ step: 2 }, { step: 3 }]);
  } finally {
    await browser?.close();
    server.close();
  }
}
console.log("PASS estimate scope review");
