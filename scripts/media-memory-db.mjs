// Stands in for the database when the photo and checklist server code is tested.
const read = (row, path) => path.split('.').reduce((value, key) => value?.[key], row);

function passes(value, rule) {
  const values = Array.isArray(value) ? value : [value];
  if (rule && typeof rule === 'object' && !Array.isArray(rule)) {
    return Object.entries(rule).every(([op, arg]) => {
      switch (op) {
        case '$in': return arg.some((one) => values.includes(one));
        case '$nin': return !arg.some((one) => values.includes(one));
        case '$ne': return !values.includes(arg);
        case '$gte': return value >= arg;
        case '$gt': return value > arg;
        case '$lte': return value <= arg;
        case '$lt': return value < arg;
        case '$exists': return (value !== undefined && value !== null) === arg;
        case '$regex': return values.some((one) => new RegExp(arg, rule.$options || '').test(String(one ?? '')));
        case '$options': return true;
        default: throw new Error(`memory db: ${op} is not supported`);
      }
    });
  }
  return values.includes(rule);
}

const matches = (row, query = {}) => Object.entries(query || {}).every(([key, rule]) => {
  if (key === '$or') return rule.some((part) => matches(row, part));
  if (key === '$and') return rule.every((part) => matches(row, part));
  return passes(read(row, key), rule);
});

function write(row, path, change) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((value, key) => (value[key] ||= {}), row);
  target[last] = change(target[last]);
  if (target[last] === undefined) delete target[last];
}

const EDITS = {
  $set: (arg) => () => arg,
  $unset: () => () => undefined,
  $inc: (arg) => (value) => (value || 0) + arg,
  $addToSet: (arg) => (value) => [...new Set([...(value || []), arg])],
  $pull: (arg) => (value) => (value || []).filter((one) => one !== arg),
};

let made = 0;
let clock = Date.parse('2026-12-01T12:00:00Z');
const tick = () => new Date((clock += 1)).toISOString();
const copy = (value) => (value === undefined ? value : structuredClone(value));
const pause = () => new Promise((resolve) => setImmediate(resolve));

function makeEntity(name, faults) {
  const rows = [];
  const step = async (act) => {
    await pause();
    const fault = faults.find((one) => one.entity === name && one.act === act);
    if (!fault) return;
    faults.splice(faults.indexOf(fault), 1);
    throw Object.assign(new Error('made-up outage'), { status: 503 });
  };
  const sorted = (list, sort) => {
    const key = String(sort || '').replace(/^-/, '');
    if (!key) return list;
    const way = String(sort).startsWith('-') ? -1 : 1;
    return [...list].sort((a, b) => (String(read(a, key) ?? '') < String(read(b, key) ?? '') ? -way : way));
  };
  const entity = {
    rows,
    async filter(query, options, limit = 50, skip = 0) {
      await step('filter');
      if (options && typeof options === 'object') {
        const items = sorted(rows.filter((row) => matches(row, query)), options.sort).slice(0, options.limit);
        return { items: copy(items), has_more: false, next_cursor: null };
      }
      return copy(sorted(rows.filter((row) => matches(row, query)), options).slice(skip, skip + limit));
    },
    list: (sort, limit) => entity.filter({}, sort, limit),
    async count(query) { await step('count'); return rows.filter((row) => matches(row, query)).length; },
    async aggregate({ query, groupBy }) {
      await step('aggregate');
      const groups = new Map();
      for (const row of rows.filter((one) => matches(one, query))) groups.set(row[groupBy], (groups.get(row[groupBy]) || 0) + 1);
      return { rows: [...groups].map(([value, count]) => ({ [groupBy]: value, count })) };
    },
    async get(id) {
      await step('get');
      const row = rows.find((one) => one.id === id);
      if (!row) throw Object.assign(new Error('Not found'), { status: 404 });
      return copy(row);
    },
    async create(values) {
      await step('create');
      const now = tick();
      const row = { id: `${name.toLowerCase()}_${String((made += 1)).padStart(6, '0')}`, created_date: now, updated_date: now, ...copy(values) };
      rows.push(row);
      return copy(row);
    },
    async bulkCreate(list) { return Promise.all(list.map(entity.create)); },
    async bulkUpdate(list) { for (const { id, ...values } of list) Object.assign(rows.find((row) => row.id === id), copy(values), { updated_date: tick() }); return list; },
    async update(id, values) {
      await step('update');
      return copy(Object.assign(rows.find((row) => row.id === id), copy(values), { updated_date: tick() }));
    },
    async updateMany(query, change) {
      await step('updateMany');
      const list = rows.filter((row) => matches(row, query));
      for (const row of list) {
        for (const [op, fields] of Object.entries(change)) for (const [path, arg] of Object.entries(fields)) write(row, path, EDITS[op](copy(arg)));
        row.updated_date = tick();
      }
      return { updated: list.length, has_more: false };
    },
    async delete(id) {
      await step('delete');
      const place = rows.findIndex((row) => row.id === id);
      if (place < 0) throw Object.assign(new Error('Not found'), { status: 404 });
      rows.splice(place, 1);
    },
    async deleteMany(query) { await step('deleteMany'); for (const row of rows.filter((one) => matches(one, query))) rows.splice(rows.indexOf(row), 1); },
  };
  return entity;
}

// `faults` lists calls that should fail once: { entity, act }.
export function makeDb() {
  const faults = [];
  const known = {};
  const entities = new Proxy(known, { get: (_, name) => (typeof name === 'string' ? (known[name] ||= makeEntity(name, faults)) : undefined) });
  return { entities, faults };
}