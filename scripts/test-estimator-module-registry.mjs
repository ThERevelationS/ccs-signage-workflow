import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { ESTIMATOR_MODULES as shared, KNOWN_ESTIMATOR_MODULE_KEYS } from "../base44/shared/estimatorModules.js";
import { ESTIMATOR_AI_MODULE_KEYS } from "../base44/shared/estimatorAiModelPolicy.js";
import { ESTIMATOR_MODULES as builders, getModule } from "../src/components/estimator/moduleRegistry.js";
import { ESTIMATOR_MODULE_KEYS as intake, MODULE_QUESTION_MAP } from "../src/components/estimator/estimatorModuleKeys.js";

const { text } = buildSync({
  entryPoints: ["base44/shared/estimatorDesignActionWire.ts"], bundle: true, write: false, format: "esm",
}).outputFiles[0];
const wire = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);

assert.deepEqual(intake.map((row) => row.module_key), KNOWN_ESTIMATOR_MODULE_KEYS);
assert.deepEqual(ESTIMATOR_AI_MODULE_KEYS, KNOWN_ESTIMATOR_MODULE_KEYS);
assert.deepEqual(wire.ESTIMATOR_DESIGN_MODULE_KEYS, KNOWN_ESTIMATOR_MODULE_KEYS);
assert.deepEqual(intake.filter((row) => row.intake_shell === "implemented").map((row) => row.module_key), ["foundation"]);
for (const key of Object.keys(MODULE_QUESTION_MAP)) assert.ok(KNOWN_ESTIMATOR_MODULE_KEYS.includes(key));

assert.deepEqual(builders.map(({ key }) => key), shared.map(({ key }) => key));
assert.equal(getModule("channel_letters").page, "ChannelLetterEstimator");
assert.equal(getModule("painting").entity, "Project");
for (const key of ["custom", "channel", "permitting", undefined, "constructor"]) assert.equal(getModule(key), undefined);

const classify = (module_key) => wire.classifyEstimatorDesignRequest({ action: "propose", module_key });
assert.equal(classify("foundation").request.module_key, "foundation");
for (const key of ["channel", "channel_letters", "custom", "metal", "permitting"]) {
  assert.equal(classify(key).error, "module_not_implemented");
}
for (const key of ["neon", "cabinet", "monument", "pylon", "masonry", undefined]) {
  assert.equal(classify(key).error, "unknown_module");
}
console.log("PASS estimator-module-registry");
