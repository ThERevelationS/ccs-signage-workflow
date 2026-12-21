// SIPS browser acceptance uses only the local Vite fixture endpoint.
// No production Base44 client, credentials or live records are ever imported.
async function fixture(op, data = {}) {
  const response = await fetch("/__sips_fixture", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, ...data }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Synthetic fixture request failed");
  return result;
}
// Match the current protected Work Order field-save API in this in-memory
// browser fixture. It never calls an actual Base44 backend function.
const equal = (a, b) => {
  if ((a === null || a === undefined || a === "") && (b === null || b === undefined || b === "")) return true;
  const normalize = value => Array.isArray(value) ? value.map(normalize) :
    value && typeof value === "object" ? Object.keys(value).sort().reduce((result, key) => {
      result[key] = normalize(value[key]);
      return result;
    }, {}) : value;
  return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));
};

async function syntheticFieldHistoryAction(request) {
  if (request?.action !== "save" || request.entity_type !== "WorkOrder" || !request.entity_id) {
    throw new Error("Unsupported isolated field-history request");
  }
  const before = await fixture("get", { id: request.entity_id });
  if (!before) return { data: { success: false, error: "Synthetic Work Order not found" } };
  const changed = Object.entries(request.next_fields || {}).find(([field, next]) =>
    !Object.hasOwn(request.expected_fields || {}, field) ||
    (!equal(before[field], request.expected_fields[field]) && !equal(before[field], next))
  );
  if (changed) return { data: { success: false, error: `This field changed in another session (${changed[0]}). Reload before saving.` } };
  const changedGuard = Object.entries(request.guard_fields || {}).find(([field, expected]) => !equal(before[field], expected));
  if (changedGuard) return { data: { success: false, error: "The record no longer matches its loaded state." } };
  // Mirror production's idempotent already-saved response: concurrent identical
  // submissions do not create a second write or strand the winning UI's focus.
  if (Object.entries(request.next_fields || {}).every(([field, next]) => equal(before[field], next))) {
    return { data: { success: true, record: before } };
  }
  try {
    const result = await fixture("updateMany", {
      query: { id: request.entity_id, updated_date: before.updated_date },
      patch: { $set: request.next_fields },
    });
    if (result.updated !== 1) {
      return { data: { success: false, error: "This record changed during saving. Reload before trying again." } };
    }
    const after = await fixture("get", { id: request.entity_id });
    if (!after) throw new Error("Synthetic saved Work Order disappeared");
    return { data: { success: true, record: after } };
  } catch (error) {
    return { data: { success: false, error: error.message } };
  }
}

// Client surface added after this harness was written: the fleet invoke
// wrapper and staff gateway import these alongside base44.
export const isRetryableFunction = () => false;
export const primeReadResponse = () => {};
export const requestGovernor = { acquire: () => {}, release: () => {} };

export const base44 = {
  functions: {
    invoke: (name, request) => {
      const fn = String(name && name.name || name);
      if (fn === "staffDataRead") {
        // The gateway migration routes every gated read through staffDataRead —
        // delegate to the entity surface so fixture-backed rows still flow.
        const serve = async (entity, query, opts) => {
          const ent = base44.entities[entity];
          if (!ent || !ent.filter) return [];
          const r = await ent.filter(query || {}, opts.sort, opts.limit, opts.skip);
          return Array.isArray(r) ? r : (r && r.items) || [];
        };
        if (request && Array.isArray(request.entities)) {
          const out = {}, errs = {};
          return Promise.all(request.entities.map((e) =>
            serve(e.entity, e.query, { sort: e.sort, limit: e.limit, skip: e.skip })
              .then((rows) => { out[e.entity] = rows; })
              .catch((err) => { errs[e.entity] = { error: String(err && err.message || err), status: 500 }; })
          )).then(() => ({ entities: out, errors: errs }));
        }
        if (request && request.id) {
          const ent = base44.entities[request.entity];
          if (ent && ent.get) {
            return Promise.resolve(ent.get(request.id)).then((row) => ({ item: row || null }));
          }
          return Promise.resolve(
            serve(request.entity, { id: request.id }, {})
              .then((rows) => ({ item: rows.find((x) => x.id === request.id) || null }))
          );
        }
        if (request && request.entity) {
          return serve(request.entity, request.query, { sort: request.sort, limit: request.limit, skip: request.skip })
            .then((items) => ({ items }));
        }
        return { items: [] };
      }
      if (fn === "boardFeed") {
        // Board-feed architecture: boards pull rows through the feed gateway
        // rather than entity filters. Serve the fixture rows in the feed shape.
        if (request && request.entity && request.entity !== "WorkOrder") return { rows: [], truncated: false };
        return Promise.resolve(fixture("list", { query: {}, limit: 500 }))
          .then((rows) => ({ rows: Array.isArray(rows) ? rows : [], truncated: false, cursor: null }));
      }
      if (name !== "fieldHistoryAction") throw new Error("Unexpected synthetic backend function: " + name);
      return syntheticFieldHistoryAction(request);
    },
  },
  entities: {
    WorkOrder: {
      filter: (query, sort, limit, skip) => fixture("list", { query, sort, limit, skip }),
      get: (id) => fixture("get", { id }),
      updateMany: (query, patch) => fixture("updateMany", { query, patch }),
    },
    AuthorizedEmail: { list: async () => [] },
    GlobalSettings: {
      filter: async (query) => !query || !query.setting_key || query.setting_key === "salesTaskDescriptions"
        ? [{ setting_key: "salesTaskDescriptions", setting_value: { items: [
          { text: "Synthetic install", page: "SIPs", wip: true },
        ] } }]
        : [],
    },
  },
};
