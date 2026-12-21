// Minimal isolation: does KioskProvider/useKiosk work in the vite harness shape
// used by test-focus-layout-browser.mjs?
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { mkdtemp, writeFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const { chromium } = await import("/tmp/sips-browser-check/node_modules/playwright/index.mjs");

const appRoot = process.cwd().replace(/\\/g, "/");
const scratch = await mkdtemp(path.join(tmpdir(), "kiosk-mini-"));
let server, browser;
try {
  await symlink(path.join(process.cwd(), "node_modules"), path.join(scratch, "node_modules"), "dir");
  await writeFile(path.join(scratch, "index.html"), '<div id="root"></div><script type="module" src="/main.jsx"></script>');
  await writeFile(path.join(scratch, "main.jsx"), [
    'import React from "react";',
    'import { createRoot } from "react-dom/client";',
    'import { KioskProvider, useKiosk } from "/@fs/' + appRoot + '/src/components/kiosk/KioskContext.jsx";',
    'function Inner() {',
    '  const k = useKiosk();',
    '  return <div data-testid="kiosk-ok">{String(k.isKiosk)}</div>;',
    '}',
    'createRoot(document.getElementById("root")).render(<KioskProvider><Inner /></KioskProvider>);',
  ].join("\n"));
  server = await createServer({
    configFile: false,
    root: scratch,
    plugins: [react()],
    resolve: {
      alias: [
        { find: /^@\//, replacement: appRoot + "/src/" },
      ],
    },
    server: { host: "127.0.0.1", port: 0, fs: { allow: [appRoot, scratch] } },
    logLevel: "error",
  });
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  page.on("pageerror", err => console.log("PGFAIL", String(err).slice(0, 240)));
  page.on("console", msg => { if (msg.type() === "error") console.log("PGERR", msg.text().slice(0, 240)); });
  await page.goto(origin, { waitUntil: "networkidle" });
  const ok = await page.evaluate(() => {
    const el = document.querySelector("[data-testid='kiosk-ok']");
    if (el) return el.textContent;
    const overlay = document.querySelector("vite-error-overlay");
    const detail = overlay && overlay.shadowRoot ? overlay.shadowRoot.textContent.replace(/\s+/g, " ").slice(0, 700) : document.body.innerHTML.slice(0, 300);
    return "MISSING: " + detail;
  });
  console.log("KIOSK RESULT:", ok);
  // Also fetch the module transform directly to see vite's 500 detail
  const modUrl = "/@fs/" + appRoot + "/src/components/kiosk/KioskContext.jsx";
  const res = await page.evaluate(async (u) => {
    const r = await fetch(u);
    return r.status + " " + (await r.text()).slice(0, 500);
  }, modUrl);
  console.log("MODFETCH:", res.replace(/\n/g, " | ").slice(0, 480));
} finally {
  if (browser) await browser.close();
  if (server) await server.close();
  await rm(scratch, { recursive: true, force: true });
}
