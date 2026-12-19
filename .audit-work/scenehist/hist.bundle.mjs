// src/components/estimator/foundation/foundationSceneTransforms.js
var INCHES_PER_FOOT = 12;
var PLAN_TO_WORLD_SCALE = 1 / INCHES_PER_FOOT;
var DEFAULT_PLAN_EXTENT = Object.freeze({ width: 480, depth: 320 });
var DEFAULT_ZOOM_RANGE = Object.freeze({ min: 0.5, max: 2 });
var DEG_TO_RAD = Math.PI / 180;

// src/components/estimator/foundation/foundationLayoutModel.js
var finiteNumber = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
function foundationLayoutFootprint(item) {
  if (!item || typeof item !== "object") return null;
  const w = item.foundation_type === "pillar" ? finiteNumber(item.diameter) : finiteNumber(item.length_inches);
  const d = item.foundation_type === "pillar" ? finiteNumber(item.diameter) : finiteNumber(item.width_inches);
  if (w === null || d === null || w <= 0 || d <= 0) return null;
  return { width: w, depth: d };
}
function layoutPositionInches(item) {
  if (!item || typeof item !== "object") return { valid: false, x_inches: 0, z_inches: 0 };
  const read = (v) => {
    if (v === void 0 || v === null) return 0;
    return finiteNumber(v);
  };
  const x = read(item.x_inches);
  const z = read(item.z_inches);
  if (x === null || z === null) return { valid: false, x_inches: 0, z_inches: 0 };
  return { valid: true, x_inches: x, z_inches: z };
}
function layoutItemFingerprint(item) {
  if (!item || typeof item !== "object") return null;
  const fp = foundationLayoutFootprint(item);
  const pos = layoutPositionInches(item);
  return JSON.stringify({
    v: pos.valid,
    t: item.foundation_type || null,
    x: pos.x_inches,
    z: pos.z_inches,
    w: fp?.width ?? null,
    d: fp?.depth ?? null,
    r: item.rotation_degrees ?? null
  });
}

// src/components/estimator/foundation/foundationSceneHistory.js
var fin = (v) => typeof v === "number" && Number.isFinite(v);
var SCENE_HISTORY_CAPACITY = 100;
var SCENE_HISTORY_COALESCE_WINDOW_MS = 1200;
var wallAnchorPart = (wall) => JSON.stringify({
  pts: Array.isArray(wall?.shape?.points) ? wall.shape.points : null,
  closed: wall?.shape?.closed === true
});
function sceneLayoutAnchor(scene) {
  const s = Array.isArray(scene) ? { items: scene } : scene && typeof scene === "object" ? scene : {};
  const fp = (rows, f) => Array.isArray(rows) ? rows.map(f).join(",") : "";
  return `i:${fp(s.items, layoutItemFingerprint)}|p:${fp(s.poles, layoutItemFingerprint)}|w:${fp(s.walls, wallAnchorPart)}`;
}
function rowsWithPatch(rows, index, patch) {
  if (!Array.isArray(rows)) return rows;
  if (typeof index !== "number" || index < 0 || index >= rows.length || !patch) return rows;
  return rows.map((r, i) => i === index ? { ...r, ...patch } : r);
}
var hasAnchor = (v) => v !== void 0 && v !== null;
function createSceneHistory({
  capacity = SCENE_HISTORY_CAPACITY,
  coalesceWindowMs = SCENE_HISTORY_COALESCE_WINDOW_MS,
  now = () => Date.now(),
  equal
} = {}) {
  const eq = typeof equal === "function" ? equal : (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const cap = fin(capacity) && capacity >= 1 ? Math.floor(capacity) : SCENE_HISTORY_CAPACITY;
  const window_ = coalesceWindowMs === Infinity ? Infinity : fin(coalesceWindowMs) && coalesceWindowMs >= 0 ? coalesceWindowMs : SCENE_HISTORY_COALESCE_WINDOW_MS;
  const clock = typeof now === "function" ? now : () => Date.now();
  let past = [];
  let future = [];
  let open = null;
  let detached = 0;
  let currentAnchor;
  let anchored = false;
  let seq = 0;
  let stateVersion = 0;
  const listeners = /* @__PURE__ */ new Set();
  const emit = () => {
    stateVersion += 1;
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
      }
    }
  };
  const info = (e, i) => ({
    id: e.id,
    kind: e.kind ?? null,
    method: e.method ?? null,
    label: e.label ?? null,
    target: e.target ?? null,
    moves: e.moves ?? 1,
    openedAt: e.openedAt ?? null,
    committedAt: e.committedAt ?? null,
    lastAt: e.lastAt ?? null,
    detached: typeof i === "number" ? i < detached : false
  });
  const markDetached = () => {
    let changed = false;
    if (open) {
      open = null;
      changed = true;
    }
    if (future.length) {
      future = [];
      changed = true;
    }
    if (detached !== past.length) {
      detached = past.length;
      changed = true;
    }
    return changed;
  };
  const boundStacks = () => {
    while (past.length > cap) {
      past.shift();
      if (detached > 0) detached -= 1;
    }
    while (future.length > cap) future.pop();
  };
  const topApplies = () => past.length > detached && (!hasAnchor(past[past.length - 1].afterAnchor) || past[past.length - 1].afterAnchor === currentAnchor);
  const topRedoApplies = () => future.length > 0 && (!hasAnchor(future[0].beforeAnchor) || future[0].beforeAnchor === currentAnchor);
  const seedAnchor = (anchor) => {
    if (!anchored && hasAnchor(anchor)) {
      anchored = true;
      currentAnchor = anchor;
    }
  };
  const reconcileBase = (beforeAnchor) => {
    if (anchored && hasAnchor(beforeAnchor) && beforeAnchor !== currentAnchor) return markDetached();
    return false;
  };
  const observe = (anchor) => {
    if (!hasAnchor(anchor)) return { status: "unanchored" };
    if (!anchored) {
      anchored = true;
      currentAnchor = anchor;
      return { status: "anchored" };
    }
    if (anchor === currentAnchor) return { status: "current" };
    const changed = markDetached();
    currentAnchor = anchor;
    if (changed) emit();
    return { status: "detached", detached };
  };
  const clear = (anchor) => {
    past = [];
    future = [];
    open = null;
    detached = 0;
    anchored = false;
    currentAnchor = void 0;
    if (hasAnchor(anchor)) {
      anchored = true;
      currentAnchor = anchor;
    }
    emit();
    return { status: "cleared" };
  };
  const recordEdit = (edit = {}) => {
    const at = fin(edit.at) ? edit.at : clock();
    if (open) commitStroke({ at });
    if (anchored && !(hasAnchor(edit.beforeAnchor) && hasAnchor(edit.afterAnchor))) {
      return { status: "ignored-unanchored" };
    }
    if (hasAnchor(edit.beforeAnchor) && edit.beforeAnchor === edit.afterAnchor && eq(edit.before, edit.after)) {
      return { status: "ignored-noop" };
    }
    seedAnchor(edit.beforeAnchor);
    const detachedBefore = reconcileBase(edit.beforeAnchor) ? detached : null;
    const key = edit.coalesceKey ?? null;
    const top = past[past.length - 1];
    const mergeable = key != null && top && past.length - 1 >= detached && top.coalesceKey === key && top.mergeable !== false && (!hasAnchor(edit.beforeAnchor) || !hasAnchor(top.afterAnchor) || edit.beforeAnchor === top.afterAnchor) && window_ > 0 && at - top.lastAt <= window_;
    if (mergeable) {
      top.after = edit.after;
      if (hasAnchor(edit.afterAnchor)) {
        top.afterAnchor = edit.afterAnchor;
        currentAnchor = edit.afterAnchor;
      }
      top.lastAt = at;
      top.moves = (top.moves ?? 1) + 1;
      if (edit.label) top.label = edit.label;
      future = [];
      if (hasAnchor(top.beforeAnchor) && top.beforeAnchor === top.afterAnchor && eq(top.before, top.after)) {
        past.pop();
        emit();
        return { status: "merged-noop", detachedBefore };
      }
      emit();
      return { status: "merged", entry: top, detachedBefore };
    }
    const entry = {
      id: seq += 1,
      kind: edit.kind ?? null,
      method: edit.method ?? null,
      label: edit.label ?? null,
      target: edit.target ?? null,
      coalesceKey: key,
      before: edit.before,
      after: edit.after,
      beforeAnchor: edit.beforeAnchor,
      afterAnchor: edit.afterAnchor,
      mergeable: edit.mergeable,
      openedAt: at,
      committedAt: at,
      lastAt: at,
      moves: 1
    };
    past.push(entry);
    boundStacks();
    future = [];
    if (hasAnchor(edit.afterAnchor)) currentAnchor = edit.afterAnchor;
    emit();
    return { status: "recorded", entry, detachedBefore };
  };
  const beginStroke = (opts = {}) => {
    const at = fin(opts.at) ? opts.at : clock();
    if (open) commitStroke({ at });
    if (anchored && !hasAnchor(opts.beforeAnchor)) return { status: "ignored-unanchored" };
    seedAnchor(opts.beforeAnchor);
    const detachedBefore = reconcileBase(opts.beforeAnchor) ? detached : null;
    open = {
      id: seq += 1,
      kind: opts.kind ?? null,
      method: opts.method ?? null,
      label: opts.label ?? null,
      target: opts.target ?? null,
      coalesceKey: opts.coalesceKey ?? null,
      before: opts.before,
      after: void 0,
      beforeAnchor: opts.beforeAnchor,
      afterAnchor: void 0,
      mergeable: opts.mergeable,
      openedAt: at,
      lastAt: at,
      moves: 0
    };
    emit();
    return { status: "open", stroke: open, detachedBefore };
  };
  const extendStroke = ({ after, afterAnchor, at } = {}) => {
    if (!open) return { status: "no-stroke" };
    const t = fin(at) ? at : clock();
    if (after !== void 0) open.after = after;
    if (hasAnchor(afterAnchor)) {
      open.afterAnchor = afterAnchor;
      currentAnchor = afterAnchor;
    }
    open.lastAt = t;
    open.moves = (open.moves ?? 0) + 1;
    emit();
    return { status: "extended", stroke: open };
  };
  const commitStroke = ({ after, afterAnchor, label, at } = {}) => {
    if (!open) return { status: "no-stroke" };
    const t = fin(at) ? at : clock();
    const s = open;
    open = null;
    if (after !== void 0) s.after = after;
    if (hasAnchor(afterAnchor)) {
      s.afterAnchor = afterAnchor;
      currentAnchor = afterAnchor;
    }
    if (label) s.label = label;
    if (s.after === void 0) {
      emit();
      return { status: "cancelled-empty" };
    }
    if (anchored && !hasAnchor(s.afterAnchor)) {
      emit();
      return { status: "ignored-unanchored" };
    }
    if (hasAnchor(s.beforeAnchor) && s.beforeAnchor === s.afterAnchor && eq(s.before, s.after)) {
      emit();
      return { status: "ignored-noop" };
    }
    const entry = { ...s, committedAt: t, lastAt: t, moves: Math.max(1, s.moves ?? 0) };
    past.push(entry);
    boundStacks();
    future = [];
    emit();
    return { status: "recorded", entry };
  };
  const cancelStroke = () => {
    if (!open) return { status: "no-stroke" };
    open = null;
    emit();
    return { status: "cancelled" };
  };
  const traverse = (direction, anchor, apply) => {
    if (open) return { status: "busy" };
    if (hasAnchor(anchor) && anchored && anchor !== currentAnchor) {
      return { status: "anchor-mismatch" };
    }
    const applies = direction === "undo" ? topApplies : topRedoApplies;
    if (!applies()) {
      const source = direction === "undo" ? past : future;
      if (!source.length || direction === "undo" && past.length <= detached) {
        if (direction === "undo" && past.length) {
          past = [];
          detached = 0;
          emit();
          return { status: "stale" };
        }
        return { status: source.length ? "stale" : "empty" };
      }
      if (direction === "undo") {
        if (markDetached()) emit();
        return { status: "stale" };
      }
      if (future.length) {
        future = [];
        emit();
      }
      return { status: "stale" };
    }
    const entry = direction === "undo" ? past[past.length - 1] : future[0];
    const patch = direction === "undo" ? entry.before : entry.after;
    const payload = {
      status: "applied",
      direction,
      kind: entry.kind,
      method: entry.method,
      label: entry.label,
      target: entry.target,
      patch,
      entry
    };
    if (typeof apply === "function") {
      let result;
      try {
        result = apply(payload);
      } catch {
        result = false;
      }
      if (result === false) return { status: "rejected", entry };
    }
    if (direction === "undo") {
      past.pop();
      future.unshift(entry);
      if (hasAnchor(entry.beforeAnchor)) currentAnchor = entry.beforeAnchor;
    } else {
      future.shift();
      past.push(entry);
      if (hasAnchor(entry.afterAnchor)) currentAnchor = entry.afterAnchor;
    }
    emit();
    return payload;
  };
  const undo = (anchor, apply) => traverse("undo", anchor, apply);
  const redo = (anchor, apply) => traverse("redo", anchor, apply);
  const peekUndo = () => topApplies() ? info(past[past.length - 1]) : null;
  const peekRedo = () => topRedoApplies() ? info(future[0]) : null;
  const entries = () => ({
    past: past.map((e, i) => info(e, i)),
    future: future.map((e, i) => ({ ...info(e), detached: false })),
    detached,
    open: open ? info(open) : null
  });
  const getState = () => ({
    stateVersion,
    capacity: cap,
    coalesceWindowMs: window_,
    busy: open != null,
    open: open ? info(open) : null,
    canUndo: !open && topApplies(),
    canRedo: !open && topRedoApplies(),
    undoDepth: Math.max(0, past.length - detached),
    redoDepth: future.length,
    detached,
    undoLabel: peekUndo()?.label ?? null,
    redoLabel: peekRedo()?.label ?? null
  });
  const subscribe = (fn) => {
    if (typeof fn !== "function") return () => {
    };
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  return {
    // observation + lifecycle
    observe,
    clear,
    // recording
    recordEdit,
    beginStroke,
    extendStroke,
    commitStroke,
    cancelStroke,
    // traversal
    undo,
    redo,
    // inspection + subscription
    peekUndo,
    peekRedo,
    entries,
    getState,
    subscribe,
    get stateVersion() {
      return stateVersion;
    },
    get currentAnchor() {
      return currentAnchor;
    },
    get anchored() {
      return anchored;
    }
  };
}
export {
  SCENE_HISTORY_CAPACITY,
  SCENE_HISTORY_COALESCE_WINDOW_MS,
  createSceneHistory,
  rowsWithPatch,
  sceneLayoutAnchor
};
