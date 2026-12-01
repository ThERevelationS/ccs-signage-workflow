// X1-02 — field help registry sanity: ids, field names, typical sourcing.
// Node-only: parses the registry module + greps builder sources.
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { FIELD_HELP } = await import(pathToFileURL(path.join(root, "src/components/estimator/experience/fieldHelp.js")).href);

// module_key -> a source file where the field name string must appear.
const MODULE_SOURCES = {
  cnc: "src/pages/CNCEstimator.jsx",
  laser: "src/pages/LaserEstimator.jsx",
  metal: "src/pages/MetalEstimator.jsx",
  painting: "src/pages/PaintingEstimator.jsx",
  brick_stone: "src/components/estimator/brick/BrickGeometryPanel.jsx",
  channel_letter: "src/pages/ChannelLetterEstimator.jsx",
  channel_letters: "src/pages/ChannelLetterEstimator.jsx",
  vinyl: "src/pages/VinylEstimator.jsx",
  custom_items: "src/pages/CustomItemsEstimator.jsx",
  maintenance: "src/pages/MaintenanceEstimator.jsx",
  foundation: "src/components/estimator/foundation/FoundationItemCard.jsx",
};

const sourceText = Object.fromEntries(
  Object.entries(MODULE_SOURCES).map(([k, f]) => {
    try { return [k, readFileSync(path.join(root, f), "utf8")]; }
    catch { return [k, ""]; }
  })
);
// extra sources a module's fields may legitimately live in
const EXTRA = {
  brick_stone: ["src/pages/BrickStoneEstimator.jsx"],
  vinyl: ["src/components/vinylEstimator/VinylWorkflowCard.jsx"],
  maintenance: ["src/components/signMaintenance/ServiceItemRow.jsx"],
  foundation: ["src/pages/FoundationEstimator.jsx"],
  custom_items: ["src/components/estimator/customItems/CustomItemsPanel.jsx"],
};
for (const [k, files] of Object.entries(EXTRA)) {
  for (const f of files) {
    try { sourceText[k] += "\n" + readFileSync(path.join(root, f), "utf8"); } catch { /* optional */ }
  }
}

let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.error("FAIL", msg); } };

const ids = Object.keys(FIELD_HELP);
ok(ids.length >= 60, `registry has ${ids.length} entries (expected >= 60)`);

for (const [id, e] of Object.entries(FIELD_HELP)) {
  ok(/^([a-z_]+)\.[a-z0-9_]+$/.test(id), `id "${id}" matches <module_key>.<field>`);
  const mod = id.split(".")[0];
  const field = id.slice(mod.length + 1);
  ok(MODULE_SOURCES[mod], `id "${id}" module_key "${mod}" is a known builder`);
  if (MODULE_SOURCES[mod]) {
    ok(sourceText[mod].includes(field), `field "${field}" appears in ${MODULE_SOURCES[mod]} (+ module extras)`);
  }
  const words = String(e.plain || "").trim().split(/\s+/).filter(Boolean).length;
  ok(words >= 1 && words <= 5, `"${id}".plain "${e.plain}" is 1-5 words (${words})`);
  ok(typeof e.what === "string" && e.what.length > 10, `"${id}".what is a real sentence`);
  if (e.typical !== "" && e.typical !== undefined && e.typical !== null) {
    ok(typeof e.typicalSource === "string" && /\S+\.(jsx?|mjs|ts):\d+/.test(e.typicalSource),
      `"${id}" has typical "${e.typicalSource}" — needs typicalSource file:line (got "${e.typicalSource}")`);
  }
  if (e.safeDefault === true) {
    ok(e.typical !== "" && e.typical !== undefined, `"${id}" safeDefault=true requires a code-sourced typical`);
  }
}

console.log(`${checks} checks, ${fails} failures`);
process.exit(fails ? 1 : 0);
