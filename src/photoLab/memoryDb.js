// TEMPORARY test aid, removed once the photo screens are checked.
// Stands in for the database, in this browser tab only.
const read = (row, path) => path.split(".").reduce((value, key) => value?.[key], row);

function passes(value, rule) {
  const values = Array.isArray(value) ? value : [value];
  if (rule && typeof rule === "object" && !Array.isArray(rule)) {
    return Object.entries(rule).every(([op, arg]) => {
      if (op === "$in") return arg.some((one) => values.includes(one));
      if (op === "$nin") return !arg.some((one) => values.includes(one));
      if (op === "$ne") return !values.includes(arg);
      if (op === "$gte") return value >= arg;
      if (op === "$gt") return value > arg;
      if (op === "$lte") return value <= arg;
      if (op === "$lt") return value < arg;
      if (op === "$exists") return (value !== undefined && value !== null) === arg;
      if (op === "$regex") return values.some((one) => new RegExp(arg, rule.$options || "").test(String(one ?? "")));
      if (op === "$options") return true;
      throw new Error(`lab: ${op} is not supported`);
    });
  }
  return values.includes(rule) || (rule === null && value === undefined);
}

export const matches = (row, query = {}) => Object.entries(query || {}).every(([key, rule]) => {
  if (key === "$or") return rule.some((part) => matches(row, part));
  if (key === "$and") return rule.every((part) => matches(row, part));
  return passes(read(row, key), rule);
});

function write(row, path, change) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((value, key) => (value[key] ||= {}), row);
  target[last] = change(target[last]);
  if (target[last] === undefined) delete target[last];
}

const EDITS = {
  $set: (arg) => () => arg,
  $unset: () => () => undefined,
  $inc: (arg) => (value) => (value || 0) + arg,
  $addToSet: (arg) => (value) => [...new Set([...(value || []), ...(arg?.$each || [arg])])],
  $push: (arg) => (value) => [...(value || []), ...(arg?.$each || [arg])],
  $pull: (arg) => (value) => (value || []).filter((one) => !(arg?.$in ? arg.$in.includes(one) : one === arg)),
};

let made = 0;
const newId = () => (Date.now().toString(16) + (made += 1).toString(16).padStart(13, "0")).padStart(24, "a").slice(-24);
const copy = (value) => (value === undefined ? value : structuredClone(value));

export function makeEntity(rows = []) {
  const store = rows.map((row) => ({ id: newId(), created_date: new Date().toISOString(), updated_date: new Date().toISOString(), ...row }));
  const sorted = (list, sort) => {
    const key = String(sort || "").replace(/^-/, "");
    if (!key) return list;
    const way = String(sort).startsWith("-") ? -1 : 1;
    return [...list].sort((a, b) => ((read(a, key) ?? "") < (read(b, key) ?? "") ? -way : (read(a, key) ?? "") > (read(b, key) ?? "") ? way : 0));
  };
  const entity = {
    rows: store,
    filter: async (query, options, limit = 50, skip = 0) => {
      if (options && typeof options === "object") {
        const [from, saved] = options.cursor ? JSON.parse(atob(options.cursor)) : [0, { query, sort: options.sort }];
        const list = sorted(store.filter((row) => matches(row, saved.query)), saved.sort);
        const items = list.slice(from, from + options.limit);
        const has_more = list.length > from + options.limit;
        return { items: copy(items), has_more, next_cursor: has_more ? btoa(JSON.stringify([from + options.limit, saved])) : null };
      }
      return copy(sorted(store.filter((row) => matches(row, query)), options).slice(skip, skip + limit));
    },
    list: async (options, limit) => entity.filter({}, options, limit),
    count: async (query) => store.filter((row) => matches(row, query)).length,
    aggregate: async ({ query, groupBy }) => {
      const groups = new Map();
      for (const row of store.filter((one) => matches(one, query))) groups.set(read(row, groupBy), (groups.get(read(row, groupBy)) || 0) + 1);
      return { rows: [...groups].map(([value, count]) => ({ [groupBy]: value, count })) };
    },
    get: async (id) => {
      const row = store.find((one) => one.id === id);
      if (!row) throw Object.assign(new Error("Not found"), { status: 404 });
      return copy(row);
    },
    create: async (values) => {
      const now = new Date().toISOString();
      const row = { id: newId(), created_date: now, updated_date: now, ...copy(values) };
      store.push(row);
      return copy(row);
    },
    bulkCreate: async (list) => Promise.all(list.map(entity.create)),
    update: async (id, values) => {
      const row = store.find((one) => one.id === id);
      Object.assign(row, copy(values), { updated_date: new Date().toISOString() });
      return copy(row);
    },
    updateMany: async (query, change) => {
      const list = store.filter((row) => matches(row, query));
      for (const row of list) {
        for (const [op, fields] of Object.entries(change)) for (const [path, arg] of Object.entries(fields)) write(row, path, EDITS[op](copy(arg)));
        row.updated_date = new Date().toISOString();
      }
      return { updated: list.length, has_more: false };
    },
    delete: async (id) => { store.splice(store.findIndex((row) => row.id === id), 1); },
    deleteMany: async (query) => { for (const row of store.filter((one) => matches(one, query))) store.splice(store.indexOf(row), 1); },
    subscribe: () => () => {},
  };
  return entity;
}

export function makeDb(seed) {
  const entities = Object.fromEntries(Object.entries(seed).map(([name, rows]) => [name, makeEntity(rows)]));
  return new Proxy(entities, { get: (known, name) => (typeof name === "string" ? (known[name] ||= makeEntity()) : undefined) });
}