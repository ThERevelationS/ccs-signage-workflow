import assert from "node:assert/strict";// Synthetic coverage for the Tier-1 face scan hardening: scaled quality gate,
// two-pass detection fallback, brightness estimate, and the 3-of-5 match voter.
// No camera, models, or production data are involved.

import { readFileSync } from "node:fs";
import vm from "node:vm";

const runtimeSource = readFileSync("src/components/timeclock/faceScanRuntime.js", "utf8");
const componentSource = readFileSync("src/components/timeclock/FaceRecognition.jsx", "utf8");
let passed = 0;
const test = async (name, fn) => { await fn(); passed += 1; console.log("PASS " + name); };

function loadRuntime({ firstPass = null, secondPass = null, passes = null } = {}) {
  const calls = [];
  const timers = [];
  const faceapi = {
    TinyFaceDetectorOptions: class {
      constructor(opts) { this.opts = opts; }
    },
    detectSingleFace(_video, opts) {
      calls.push(opts?.opts?.inputSize ?? opts?.inputSize);
      const value = passes ? passes[calls.length - 1] ?? null
        : calls.length === 1 ? firstPass : secondPass;
      // face-api tasks are thenable AND chainable: the runtime sometimes
      // awaits the landmarks-only task directly (descriptor deferred until
      // liveness proves), so the chain object itself must resolve the frame.
      const chain = {
        withFaceLandmarks() { return chain; },
        withFaceDescriptor() { return Promise.resolve(value); },
        then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
      };
      return chain;
    },
    euclideanDistance: (a, b) => Math.hypot(...a.map((v, i) => v - b[i])),
    nets: {},
  };
  const ctx = {
    faceapi, document: {}, Promise, Float32Array, Math, Number, console,
    setTimeout: (fn) => { timers.push(fn); return timers.length; },
    clearTimeout: () => { timers.length = 0; },
  };
  vm.createContext(ctx);
  vm.runInContext(
    runtimeSource
      .replace(/^import \* as faceapi.*$/m, "")
      // face-api is now lazy-loaded behind a dynamic import — the vm has no
      // module loader, so resolve it to the harness stub instead.
      .replace(/import\('face-api\.js'\)/g, "Promise.resolve(faceapi)")
      .replace(/^export /gm, "")
      + "\nthis.__x = { FACE_QUALITY, FACE_SCAN, createMatchVoter, createFaceScanSession, detectDetailedFace, descriptorDistance, estimateFaceBrightness, passesFaceQualityGate };",
    ctx,
  );
  // Runs every scheduled tick to completion; returns how many detector calls
  // happened across those ticks.
  const flush = async () => {
    const pending = timers.splice(0);
    const before = calls.length;
    for (const fn of pending) await fn();
    return calls.length - before;
  };
  return { x: ctx.__x, calls, timers, flush };
}

const det = (score, width) => ({ detection: { score, box: { width, height: width } } });

await test("quality gate enforces score floor and scaled 32px size floor", () => {
  const { x } = loadRuntime();
  assert.equal(x.FACE_QUALITY.minScore, 0.5);
  assert.equal(x.FACE_QUALITY.minBoxWidth, 32);
  assert.equal(x.passesFaceQualityGate(det(0.49, 200)), false);
  assert.equal(x.passesFaceQualityGate(det(0.5, 32)), true);
  assert.equal(x.passesFaceQualityGate(det(0.9, 31)), false, "31px box must fail");
  assert.equal(x.passesFaceQualityGate(det(0.9, 32)), true, "distant 32px face passes now");
  assert.equal(x.passesFaceQualityGate(null), false);
  assert.equal(x.passesFaceQualityGate({}), false);
});

await test("two-pass detection: cheap 320 pass wins when a face is found", async () => {
  const { x, calls } = loadRuntime({ firstPass: det(0.8, 120) });
  const video = { readyState: 4, videoWidth: 1280 };
  const result = await x.detectDetailedFace(video);
  assert.equal(result.detection.score, 0.8);
  assert.deepEqual(calls, [320], "no deep pass when the cheap pass detects");
});

await test("two-pass detection: 512 fallback finds smaller/distant faces", async () => {
  const { x, calls } = loadRuntime({ firstPass: null, secondPass: det(0.6, 40) });
  const video = { readyState: 4, videoWidth: 1280 };
  const result = await x.detectDetailedFace(video);
  assert.equal(result.detection.box.width, 40);
  assert.deepEqual(calls, [320, 512], "deep pass only runs after a miss");
});

await test("weak first-pass detection escalates to the 512 pass for a better descriptor", async () => {
  const { x, calls } = loadRuntime({ firstPass: det(0.55, 40), secondPass: det(0.9, 80) });
  const video = { readyState: 4, videoWidth: 1280 };
  const result = await x.detectDetailedFace(video);
  assert.equal(result.detection.score, 0.9, "the stronger deep-pass detection wins");
  assert.deepEqual(calls, [320, 512], "marginal faces retry at the higher input size");
});

await test("weak first-pass detection is kept when the deep pass misses", async () => {
  const { x, calls } = loadRuntime({ firstPass: det(0.55, 40), secondPass: null });
  const video = { readyState: 4, videoWidth: 1280 };
  const result = await x.detectDetailedFace(video);
  assert.equal(result.detection.score, 0.55, "a weak detection beats none");
  assert.deepEqual(calls, [320, 512]);
});

await test("detectDetailedFace skips unready video without detector calls", async () => {
  const { x, calls } = loadRuntime();
  assert.equal(await x.detectDetailedFace(null), null);
  assert.equal(await x.detectDetailedFace({ readyState: 1, videoWidth: 1280 }), null);
  assert.deepEqual(calls, []);
});

await test("match voter requires 3-of-5 on the same identity", () => {
  const { x } = loadRuntime();
  const user = { id: "u1" };
  const vote = x.createMatchVoter({ required: 3, window: 5 });
  assert.equal(vote(user), null);
  assert.equal(vote(user), null);
  assert.equal(vote(user), user, "3 consecutive frames confirm");
});

await test("match voter tolerates a miss inside the window", () => {
  const { x } = loadRuntime();
  const user = { id: "u1" };
  const vote = x.createMatchVoter({ required: 3, window: 5 });
  vote(user);
  vote(null);          // missed frame counts against the window
  assert.equal(vote(user), null, "2-of-5 is not enough");
  assert.equal(vote(user), user, "3-of-5 with one miss confirms");
});

await test("match voter cannot confirm while latest frame is a different user or a miss", () => {
  const { x } = loadRuntime();
  const a = { id: "a" }, b = { id: "b" };
  const vote = x.createMatchVoter({ required: 3, window: 5 });
  vote(a); vote(a); vote(a);
  assert.equal(vote(b), null, "switching users breaks the run even inside the window");
  assert.equal(vote(a), a, "returning to the same user can still confirm");
  const vote2 = x.createMatchVoter({ required: 3, window: 5 });
  vote2(a); vote2(a); vote2(a); vote2(a); vote2(a);
  assert.equal(vote2(null), null, "a trailing miss cannot confirm a stale identity");
});

await test("match voter evicts votes older than the window", () => {
  const { x } = loadRuntime();
  const a = { id: "a" };
  const vote = x.createMatchVoter({ required: 3, window: 5 });
  vote(a); vote(null); vote(null); vote(null); vote(null); // window now all misses
  assert.equal(vote(a), null, "the aged-out first vote no longer counts");
  assert.equal(vote(a), null);
  assert.equal(vote(a), a);
});

await test("brightness estimator guards malformed boxes", () => {
  const { x } = loadRuntime();
  assert.equal(x.estimateFaceBrightness({}, null), null);
  assert.equal(x.estimateFaceBrightness({}, { width: 0, height: 10 }), null);
});

await test("shared scan session serializes detections and feeds the voter only on real frames", async () => {
  const { x, calls, flush } = loadRuntime({ passes: [null, null, null, null] });
  const video = { readyState: 4, videoWidth: 1280 };
  const frames = [];
  const session = x.createFaceScanSession({
    getVideo: () => video,
    matchFace: () => null,
    onFrame: (f) => frames.push(f.status),
  });
  session.start();
  assert.equal(await flush(), 2, "one detectDetailedFace per tick - 320 pass plus 512 fallback, no overlap");
  assert.equal(await flush(), 2);
  assert.deepEqual(frames, ["no-face", "no-face"], "real misses reach onFrame and the voter");
  session.stop();
  assert.equal(await flush(), 0, "a stopped session runs no more detections");
  assert.equal(calls.length, 4, "every tick ran the 320 pass then the 512 fallback");
});

await test("shared scan session confirms through the voter and reports verified winners", async () => {
  // Liveness hardening: recognition is held until the probe proves a live
  // face (blink, nose drift, or the 4.5s escape hatch). Model drift honestly —
  // nose x-position shifts across frames beyond LIVENESS.noseDriftRatio of the
  // box width — then the voter choreography resumes exactly as before.
  const liveFace = (noseX) => ({
    detection: { score: 0.8, box: { x: 100, width: 120, height: 120 } },
    descriptor: [1, 2, 3],
    landmarks: { positions: Array.from({ length: 68 }, (_, i) => ({ x: i === 30 ? noseX : 0, y: 0 })) },
  });
  // rel drift: frame1 (150-100)/120=0.417 baseline; frame2 (170-100)/120=0.583
  // → |0.583-0.417| = 0.167 > 0.12 noseDriftRatio → frame 2 proves liveness.
  const passes = [liveFace(150), liveFace(170), liveFace(170), liveFace(170)];
  const { x, flush } = loadRuntime({ passes });
  const video = { readyState: 4, videoWidth: 1280 };
  const user = { id: "u1", full_name: "Ada" };
  const frames = [];
  const session = x.createFaceScanSession({
    getVideo: () => video,
    matchFace: () => user,
    onFrame: (f) => frames.push(f.status),
  });
  session.start();
  await flush(); await flush(); await flush(); await flush();
  assert.deepEqual(frames, ["liveness", "verifying", "verifying", "recognized"],
    "liveness proves on the drifted frame, then 3-of-5 same-identity frames confirm");
  session.stop();
});

await test("shared scan session reports low-quality and dim frames as misses", async () => {
  const { x, flush } = loadRuntime({ passes: [det(0.4, 200)] });
  const video = { readyState: 4, videoWidth: 1280 };
  const frames = [];
  const session = x.createFaceScanSession({
    getVideo: () => video,
    matchFace: () => { throw new Error("must not match on a gated frame"); },
    onFrame: (f) => frames.push(f.status),
  });
  session.start();
  await flush();
  assert.deepEqual(frames, ["low-quality"]);
  session.stop();
});

await test("runtime owns the voter defaults and the dim-light match gate", () => {
  assert.match(runtimeSource, /required: FACE_SCAN\.requiredVotes, window: FACE_SCAN\.voteWindow/);
  assert.match(runtimeSource, /voter\(null\)/, "real misses must enter the window");
  assert.match(runtimeSource, /const matched = !live \|\| dim \|\| !hasDescriptor \? null : matchFace/, "dim, unproved-live, and descriptorless frames never reach the matcher");
  assert.match(runtimeSource, /FACE_SCAN = \{ intervalMs: 120, requiredVotes: 3, voteWindow: 6, captureFrames: 3 \}/);
});

await test("component requests higher-resolution video and delegates to the shared session", () => {
  assert.match(componentSource, /width: \{ ideal: 1280 \}, height: \{ ideal: 720 \}/);
  assert.match(componentSource, /createFaceScanSession\(\{/);
  // Capture mode (server-side matching): the session is created with no
  // client-side matchFace — templates never reach the browser — and recognition
  // fires only after the backend verify accepts the probe batch.
  assert.doesNotMatch(componentSource, /matchFace:/, "capture mode must not keep a client-side matcher");
  assert.match(componentSource, /onVerifyRef\.current\?\.\(descriptors\)/, "the probe batch ships to the backend verifier");
  assert.match(componentSource, /onRecognizedRef\.current\?\.\(user, descriptors\[0\]\)/, "recognition fires only after server verification");
  assert.doesNotMatch(componentSource, /box\.width < 80/, "fixed 80px floor must be gone");
  assert.doesNotMatch(componentSource, /setInterval\(async/, "the old fixed-cadence interval is gone");
});

await test("component dims out instead of matching under poor light", () => {
  assert.match(componentSource, /Lighting is dim\. Move to better light/);
  assert.match(componentSource, /Lighting is too dim to enroll well/, "enrollment rejects dim captures");
  assert.match(componentSource, /estimateFaceBrightness\(videoRef\.current, detection\.detection\.box\)/);
});

await test("enrollment captures continuously with pose dedupe instead of per-shot countdowns", () => {
  assert.match(componentSource, /ENROLL_MIN_POSE_DISTANCE/);
  assert.match(componentSource, /descriptorDistance\(d, descriptor\) < ENROLL_MIN_POSE_DISTANCE/);
  assert.match(componentSource, /ENROLL_MAX_STALL/, "a stall bypass keeps stationary enrollment completable");
  assert.doesNotMatch(componentSource, /startCountdown|countdownIntervalRef/, "3-second countdowns are gone");
});

await test("admin and kiosk scans share the runtime session and descriptor pipeline", () => {
  const qc = readFileSync("src/components/timeclock/QuickClockSection.jsx", "utf8");
  assert.match(qc, /createFaceScanSession\(\{/);
  assert.doesNotMatch(qc, /detectDetailedFace\(|createMatchVoter\(|estimateFaceBrightness\(|passesFaceQualityGate\(/,
    "the kiosk must not keep its own copy of the detection pipeline");
  const admin = readFileSync("src/pages/AdminSettings.jsx", "utf8");
  assert.match(admin, /issueAdminSettingsAccess", \{ session_token: sessionToken, face_descriptors: descriptors \}/,
    "face-only capability requests are gone - session + face, same as the kiosk");
});

await test("scan reticle is a pointer-events-none overlay keyed to scan state", () => {
  assert.match(componentSource, /scan-reticle scan-tone-\$\{scanTone\}/);
  assert.match(componentSource, /aria-hidden="true"/);
  assert.match(componentSource, /isScanning && !recognizedUser/);
  for (const cls of ["scan-bracket", "scan-oval", "scan-line"]) {
    assert.ok(componentSource.includes(cls), "reticle must render " + cls);
  }
  assert.doesNotMatch(componentSource, /border-4 border-purple-500 animate-pulse/, "old pulsing border must be gone");
});

await test("reticle tone derives from recognition state", () => {
  assert.match(componentSource, /recognizedUser \? "success"/);
  assert.match(componentSource, /includes\("verifying"\) \? "verifying"/);
  assert.match(componentSource, /includes\("dim"\) \? "dim"/);
});

await test("success overlay draws the check and bursts the ring", () => {
  assert.match(componentSource, /success-burst/);
  assert.match(componentSource, /check-draw/);
});

await test("scan CSS provides all tones and reduced-motion fallbacks", () => {
  const cssSource = readFileSync("src/index.css", "utf8");
  for (const cls of ["scanSweep", "scanBreath", "successRing", "drawCheck", "scan-reticle", "scan-tone-scanning", "scan-tone-verifying", "scan-tone-dim", "scan-tone-success", "success-burst", "check-draw"]) {
    assert.ok(cssSource.includes(cls), "index.css must define " + cls);
  }
  const rmBlocks = cssSource.split("@media (prefers-reduced-motion").slice(1).join("\n");
  assert.match(rmBlocks, /\.scan-line, \.scan-oval, \.success-burst, \.check-draw \{ animation: none !important; \}/,
    "some reduced-motion block must neutralize the scan animations");
});

await test("QuickClockSection inline face scan uses the same reticle", () => {
  const qc = readFileSync("src/components/timeclock/QuickClockSection.jsx", "utf8");
  assert.match(qc, /scan-reticle scan-tone-scanning/);
  assert.doesNotMatch(qc, /border-4 border-purple-500[^]*animate-pulse/, "old pulsing border must be gone from the kiosk scan too");
  for (const cls of ["scan-bracket", "scan-oval", "scan-line"]) {
    assert.ok(qc.includes(cls), "kiosk reticle must render " + cls);
  }
});

await test("clock-in notification draws its check/x and bursts", () => {
  const qc = readFileSync("src/components/timeclock/QuickClockSection.jsx", "utf8");
  const notif = qc.slice(qc.indexOf("{notification && ("), qc.indexOf("clay-card p-6"));
  assert.match(notif, /success-burst/);
  assert.match(notif, /check-draw" d="M4 12\.5l5 5L20 6\.5"/);
  assert.match(notif, /check-draw" d="M6 6l12 12M18 6L6 18"/);
});

await test("punch button has press feedback and focus ring", () => {
  const qc = readFileSync("src/components/timeclock/QuickClockSection.jsx", "utf8");
  assert.match(qc, /motion-safe:active:scale-(?:95|\[0\.9\d?\])/);
  assert.match(qc, /focus-visible:ring-purple-400\/60/);
});

await test("TimeClock page has the ambient backdrop", () => {
  const page = readFileSync("src/pages/TimeClock.jsx", "utf8");
  assert.match(page, /min-h-screen p-4 sm:p-6 ambient-mesh/);
});

test("QRScanner shows the scan reticle while scanning", () => {
  const src = readFileSync("src/components/timeclock/QRScanner.jsx", "utf8");
  assert.match(src, /scan-reticle scan-tone-scanning/);
  for (const cls of ["tl", "tr", "bl", "br"]) assert.match(src, new RegExp(`scan-bracket ${cls}`));
  assert.match(src, /scan-oval/);
  assert.match(src, /scan-line/);
  assert.match(src, /\{isScanning && \(/, "reticle only renders while scanning");
});

setTimeout(() => console.log(`\nFACE SCAN VALIDATOR: ${passed} scenarios PASS`), 0);
setTimeout(() => console.log(`PASS ${passed}/${passed} face-scan scenarios`), 0);
