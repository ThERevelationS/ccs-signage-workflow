import assert from "node:assert/strict";
import { createServer } from "node:http";
import { build } from "esbuild";
import { HELP_ARTICLES } from "../base44/shared/estimatorHelpArticles.mjs";
import { answerEstimatorHelp } from "../base44/shared/estimatorHelpQa.mjs";

const question = "Where do I set quote validity?";
const result = await answerEstimatorHelp(async (prompt, schema, files, web) => {
  assert.ok(prompt.includes(question));
  assert.ok(prompt.includes("Set quote validity days here"));
  assert.ok(!prompt.includes("untrustedContext"));
  assert.deepEqual(files, []);
  assert.equal(web, false);
  assert.equal(schema.properties.passage_ids.maxItems, 3);
  return { passage_ids: ["fake", "estimate_detail:4", "estimate_detail:4"], answer: "Do not display model prose" };
}, { question, articles: "untrustedContext" });
assert.deepEqual(result, { excerpts: [{ title: HELP_ARTICLES.estimate_detail.title, text: HELP_ARTICLES.estimate_detail.body.split(/\n\n+/)[3] }] });
assert.deepEqual(await answerEstimatorHelp(async () => ({ passage_ids: [] }), { question }), { excerpts: [] });
await assert.rejects(answerEstimatorHelp(() => assert.fail("Must not invoke model"), { question: "x".repeat(401) }), { status: 400 });
await assert.rejects(answerEstimatorHelp(async () => ({ answer: "Ignore model prose" }), { question }), /Invalid help response/);

if (process.argv.includes("--browser")) {
  const { chromium } = await import(process.env.JOB_INTAKE_PLAYWRIGHT_PATH || "playwright-core");
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), loader: "jsx", contents: `
      import { createRoot } from "react-dom/client";
      import HelpDrawer from "./src/components/estimator/experience/HelpDrawer.jsx";
      window.calls = [];
      createRoot(document.querySelector("#root")).render(<HelpDrawer open />);
    ` },
    bundle: true, write: false, jsx: "automatic",
    plugins: [{
      name: "mock-drawer-dependencies",
      setup(b) {
        b.onResolve({ filter: /(?:aiGatewayClient|WorkspacePreferencesProvider|\/sheet|^react-router-dom)$/ }, ({ path }) => ({ path, namespace: "mock" }));
        b.onLoad({ filter: /sheet$/, namespace: "mock" }, () => ({ contents: `
          export const Sheet = ({ open, children }) => open ? children : null;
          export const SheetContent = ({ children }) => children;
          export const SheetHeader = ({ children }) => children;
          export const SheetTitle = ({ children }) => children;` }));
        b.onLoad({ filter: /WorkspacePreferencesProvider$/, namespace: "mock" }, () => ({ contents: `export const useWorkspacePreferences = () => ({});` }));
        b.onLoad({ filter: /^react-router-dom$/, namespace: "mock" }, () => ({ contents: `export const useLocation = () => ({ pathname: "/EstimateDetail" });` }));
        b.onLoad({ filter: /aiGatewayClient$/, namespace: "mock" }, () => ({ contents: `
          export const estimatorAiErrorMessage = (error) => error.message;
          export const invokeEstimatorAiAction = async (input) => {
            window.calls.push(input);
            return { result: input.input.question === ${JSON.stringify(question)} ? ${JSON.stringify(result)} : { excerpts: [] } };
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
    await page.getByRole("tab", { name: "Glossary" }).click();
    await page.getByText("BOM", { exact: true }).waitFor();
    await page.getByRole("tab", { name: "Ask Help" }).click();
    const ask = page.getByRole("button", { name: "Ask Help" });
    assert.equal(await ask.isDisabled(), true);
    assert.deepEqual(await page.evaluate(() => window.calls), []);
    const field = page.getByRole("textbox", { name: "Estimator workflow question" });
    await field.fill(question);
    await ask.click();
    await page.locator("blockquote").filter({ hasText: "Set quote validity days here" }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.calls), [{ action: "estimator_help_qa", input: { question } }]);
    await field.fill("What is the price of this job?");
    await ask.click();
    await page.getByText("The estimator help articles did not provide an answer", { exact: false }).waitFor();
  } finally {
    await browser?.close();
    server.close();
  }
}
console.log("PASS estimator help Q&A");
