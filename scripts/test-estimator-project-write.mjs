import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { buildSync, transformSync } from 'esbuild';

const projectEntities = [
  'FoundationProject', 'ChannelLetterInstallation', 'VinylProject', 'CNCProject', 'LaserProject',
  'MetalProject', 'BrickStoneProject', 'MaintenanceProject', 'Project', 'CustomItemsProject',
];
const builderEntities = [
  'BuilderProduct', 'BuilderPart', 'BuilderPartGroup', 'EstimateClipboardItem',
  'PartTemplate', 'QuickProduct', 'ProjectTemplate',
];
const adminEntityOps = {
  Settings: ['create', 'updateMany', 'deleteMany', 'filter'],
  MaintenanceActionRate: ['create', 'updateMany', 'deleteMany', 'filter'],
  ChannelLetterInstallInventory: ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'filter'],
  DimensionalLetterMaterial: ['create', 'updateMany', 'deleteMany', 'filter'],
  MaintenanceInventory: ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'filter'],
  VinylInventory: ['create', 'updateMany', 'deleteMany', 'filter'],
  VinylMachine: ['create', 'updateMany', 'filter'],
  BrickStoneInventory: ['filter'],
  LaborServiceInventory: ['create', 'updateMany', 'deleteMany', 'filter'],
};
const equipmentOps = ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'filter'];
const estimatorEntities = [
  ...projectEntities, ...builderEntities, 'BuilderPriceRevision', ...Object.keys(adminEntityOps),
  'ChannelLetterInstallEquipment', 'QuickProductCategory',
];
const copy = (value) => structuredClone(value);
const guardSource = buildSync({
  entryPoints: ['base44/shared/entityWriteTypeGuard.ts'], bundle: true, platform: 'node', format: 'cjs',
  write: false, logLevel: 'silent',
}).outputFiles[0].text;
const guardModule = { exports: {} };
runInNewContext(guardSource, { module: guardModule, exports: guardModule.exports, console });
const librarySource = transformSync(readFileSync('base44/shared/libraryFilteredRead.ts', 'utf8'), {
  loader: 'ts', format: 'cjs',
}).code;
const libraryModule = { exports: {} };
runInNewContext(librarySource, { module: libraryModule, exports: libraryModule.exports });
const privateModule = { exports: {} };
runInNewContext(transformSync(readFileSync('base44/shared/privateFields.ts', 'utf8'), { loader: 'ts', format: 'cjs' }).code, { module: privateModule, exports: privateModule.exports });

const source = transformSync(readFileSync('base44/functions/estimatorProjectWrite/entry.ts', 'utf8'), {
  loader: 'ts', format: 'cjs',
}).code;

function fixture() {
  const stores = Object.fromEntries(estimatorEntities.map((name) => [name, []]));
  const calls = [];
  let serial = 0, handler;
  const entities = Object.fromEntries(estimatorEntities.map((name) => [name, {
    async get(id) {
      const found = stores[name].find((row) => row.id === id);
      if (!found) throw Object.assign(new Error('not found'), { status: 404 });
      return copy(found);
    },
    async create(data) {
      calls.push({ entity: name, op: 'create', data: copy(data) });
      const row = { ...copy(data), id: `${name}-${++serial}`, updated_date: `v${serial}` };
      stores[name].push(row);
      return copy(row);
    },
    async filter(query, sort, limit, skip = 0) {
      calls.push({ entity: name, op: 'filter', query: copy(query), sort, limit, skip });
      return stores[name].filter((item) => Object.entries(query).every(([key, value]) => item[key] === value)).slice(skip, skip + limit).map(copy);
    },
    async update(id, data) {
      calls.push({ entity: name, op: 'update', id, data: copy(data) });
      const row = stores[name].find((item) => item.id === id);
      Object.assign(row, copy(data), { updated_date: `v${++serial}` });
      return copy(row);
    },
    async updateMany(query, update) {
      calls.push({ entity: name, op: 'updateMany', query: copy(query), update: copy(update) });
      const row = stores[name].find((item) => item.id === query.id && item.updated_date === query.updated_date);
      if (!row) return { updated: 0 };
      Object.assign(row, copy(update.$set), { updated_date: `v${++serial}` });
      return { updated: 1 };
    },
    async delete(id) {
      calls.push({ entity: name, op: 'delete', id });
      const index = stores[name].findIndex((item) => item.id === id);
      if (index >= 0) stores[name].splice(index, 1);
    },
    async deleteMany(query) {
      calls.push({ entity: name, op: 'deleteMany', query: copy(query) });
      const index = stores[name].findIndex((item) => Object.entries(query).every(([key, value]) => item[key] === value));
      if (index < 0) return { deleted: 0 };
      stores[name].splice(index, 1);
      return { deleted: 1 };
    },
  }]));
  const sdk = { asServiceRole: { entities } };
  const imports = {
    'npm:@base44/sdk@0.8.25': { createClientFromRequest: () => sdk },
    '../../shared/entityRateLimitRetry.ts': { withEntityRateLimitRetry: (value) => value },
    '../../shared/signShopSession.ts': { authenticateSignShopSession: async (_sdk, token) => {
      if (!token) throw Object.assign(new Error('Authentication required'), { status: 401 });
      return { email: token === 'other' ? 'Other@Example.test' : ' Staff@Example.test ', role: token === 'admin' ? 'admin' : 'staff' };
    } },
    '../../shared/entityWriteTypeGuard.ts': guardModule.exports,
    '../../shared/libraryFilteredRead.ts': libraryModule.exports,
    '../../shared/privateFields.ts': privateModule.exports,
  };
  runInNewContext(source, {
    require: (name) => { if (!imports[name]) throw new Error(`Unexpected import ${name}`); return imports[name]; },
    module: { exports: {} }, exports: {}, Deno: { serve: (fn) => { handler = fn; } }, Response, TextEncoder, console,
  });
  return {
    stores, calls,
    async invoke(body, token = 'staff') {
      const response = await handler(new Request('https://example.test', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...body, session_token: token }),
      }));
      return { status: response.status, body: await response.json() };
    },
  };
}

{
  for (const entity of ['PartTemplate', 'QuickProduct']) {
    const app = fixture();
    const created = await app.invoke({ entity, op: 'create', data: { owner_email: 'forged@example.test', product_group: 'my' } });
    assert.equal(created.status, 200);
    assert.equal(created.body.record.owner_email, 'staff@example.test');
    const { id } = created.body.record;
    let version = created.body.record.updated_date;
    const update = (patch) => ({ entity, op: 'updateMany', id, query: { id, updated_date: version }, update: { $set: patch } });
    const remove = () => ({ entity, op: 'deleteMany', query: { id, updated_date: version } });
    const refused = await app.invoke(update({ notes: 'bad' }), 'other');
    assert.equal(refused.status, 403);
    assert.equal(refused.body.error, 'Only the owner or an admin can change this item.');
    assert.equal((await app.invoke(remove(), 'other')).status, 403);
    assert.equal((await app.invoke(update({ notes: 'owner', owner_email: 'forged@example.test' }))).status, 200);
    assert.equal(app.stores[entity][0].owner_email, 'staff@example.test');
    version = app.stores[entity][0].updated_date;
    assert.equal((await app.invoke(update({ product_group: 'global' }))).status, 200);
    assert.equal((await app.invoke({ entity, op: 'filter', query: { id } }, 'other')).body.items.length, 1);
    version = app.stores[entity][0].updated_date;
    assert.equal((await app.invoke(update({ notes: 'still not owner' }), 'other')).status, 403);
    assert.equal((await app.invoke(update({ product_group: 'my' }))).status, 200);
    assert.equal((await app.invoke({ entity, op: 'filter', query: { id } }, 'other')).body.items.length, 0);
    version = app.stores[entity][0].updated_date;
    assert.equal((await app.invoke(update({ notes: 'admin', owner_email: 'other@example.test' }), 'admin')).status, 200);
    assert.equal(app.stores[entity][0].owner_email, 'staff@example.test');
    version = app.stores[entity][0].updated_date;
    assert.equal((await app.invoke(remove(), 'admin')).status, 200);
    assert.equal((await app.invoke(remove())).status, 404);
    app.stores[entity].push({ id: 'legacy', updated_date: 'legacy-v1', created_by_id: 'old-platform-user' });
    const claim = await app.invoke({ entity, op: 'updateMany', id: 'legacy',
      query: { id: 'legacy', updated_date: 'legacy-v1' },
      update: { $set: { notes: 'claimed', owner_email: 'forged@example.test' } } }, 'other');
    assert.equal(claim.status, 200);
    assert.equal(app.stores[entity][0].owner_email, 'other@example.test');
    assert.equal((await app.invoke({ entity, op: 'deleteMany',
      query: { id: 'legacy', updated_date: app.stores[entity][0].updated_date } }, 'other')).status, 200);
  }
  for (const entity of ['PartTemplate', 'QuickProduct', 'QuickProductCategory']) {
    const app = fixture();
    app.stores[entity].push(
      { id: 'mine', product_group: 'my', owner_email: 'STAFF@example.test' },
      { id: 'other', product_group: 'my', owner_email: 'other@example.test' },
      { id: 'shared', product_group: 'global', owner_email: 'other@example.test' },
      { id: 'legacy', product_group: 'my', created_by_id: 'old-platform-user' },
    );
    const staff = await app.invoke({ entity, op: 'filter', query: {} });
    assert.deepEqual(staff.body.items.map((row) => row.id), ['mine', 'shared', 'legacy']);
    const admin = await app.invoke({ entity, op: 'filter', query: {} }, 'admin');
    assert.equal(admin.body.items.length, 4);
  }
  const category = fixture();
  for (const op of ['create', 'update', 'updateMany', 'delete', 'deleteMany']) {
    assert.equal((await category.invoke({ entity: 'QuickProductCategory', op })).status, 403);
  }
}

{
  for (const entity of ['PartTemplate', 'QuickProduct', 'QuickProductCategory']) {
    const app = fixture();
    app.stores[entity].push(...Array.from({ length: 1001 }, (_, i) => ({
      id: `hidden-${i}`, owner_email: 'other@example.test', product_group: 'my', kind: 'match',
    })), ...Array.from({ length: 3 }, (_, i) => ({
      id: `visible-${i}`, owner_email: 'staff@example.test', product_group: 'my', kind: 'match',
    })));
    const filter = (extra = {}, token = 'staff') => app.invoke({ entity, op: 'filter', query: { kind: 'match' }, ...extra }, token);
    const first = await filter({ limit: 2, sort: 'id' });
    assert.deepEqual(first.body.items.map((row) => row.id), ['visible-0', 'visible-1']);
    assert.equal(first.body.has_more, true);
    assert.equal(first.body.truncated, true);
    assert.equal(first.body.next_cursor, null);
    assert.deepEqual(app.calls.map((call) => [call.limit, call.skip, call.sort]), [[1000, 0, 'id'], [1000, 1000, 'id']]);
    const second = await filter({ limit: 2, skip: 2 });
    assert.deepEqual(second.body.items.map((row) => row.id), ['visible-2']);
    assert.equal(second.body.has_more, false);
    assert.equal(second.body.truncated, false);
    assert.equal((await filter({ cursor: 'opaque' })).status, 400);
    const admin = await filter({ limit: 2 }, 'admin');
    assert.deepEqual(admin.body.items.map((row) => row.id), ['hidden-0', 'hidden-1']);
    assert.equal(app.calls.at(-1).limit, 2);
    app.stores[entity].push(...Array.from({ length: 5000 - app.stores[entity].length }, (_, i) => ({
      id: `more-${i}`, kind: 'match',
    })));
    const tooLarge = await filter();
    assert.equal(tooLarge.status, 413);
    assert.equal(tooLarge.body.error, 'This library is too large to filter; ask an admin.');
    app.stores[entity].pop();
    assert.equal((await filter()).status, 200);
  }
}

{
  const operations = ['create', 'update', 'updateMany', 'delete', 'deleteMany', 'filter'];
  for (const [entity, allowedOps] of Object.entries(adminEntityOps)) {
    for (const op of operations) {
      const app = fixture();
      app.stores[entity].push({ id: 'catalog', updated_date: 'v1' });
      const request = {
        entity, op, id: 'catalog', query: op === 'filter' ? {} : { id: 'catalog', updated_date: 'v1' },
        data: { notes: 'synthetic' }, update: { $set: { notes: 'updated' } },
      };
      const staff = await app.invoke(request);
      assert.equal(staff.status, 403, `${entity} ${op} staff`);
      if (allowedOps.includes(op)) {
        assert.equal(staff.body.error, 'This record type requires a CCS admin.', `${entity} ${op} staff error`);
      }
      assert.equal(app.calls.length, 0, `${entity} ${op} staff must not access the entity`);
      const admin = await app.invoke(request, 'admin');
      assert.equal(admin.status, allowedOps.includes(op) ? 200 : 403, `${entity} ${op} admin`);
    }
  }
  for (const role of ['staff', 'admin']) {
    for (const op of operations) {
      const app = fixture();
      app.stores.ChannelLetterInstallEquipment.push({ id: 'equipment', updated_date: 'v1' });
      const request = {
        entity: 'ChannelLetterInstallEquipment', op, id: 'equipment',
        query: op === 'filter' ? {} : { id: 'equipment', updated_date: 'v1' },
        data: { notes: 'synthetic' }, update: { $set: { notes: 'updated' } },
      };
      assert.equal((await app.invoke(request, role)).status, equipmentOps.includes(op) ? 200 : 403, `equipment ${op} ${role}`);
    }
  }
}

{
  const app = fixture();
  const entity = 'BuilderPartGroup';
  for (const builder_product_id of [undefined, '', '   ', null, 0, {}, []]) {
    const denied = await app.invoke({ entity, op: 'create', data: { builder_product_id } });
    assert.equal(denied.status, 403, `group create parent ${JSON.stringify(builder_product_id)}`);
    assert.equal(denied.body.error, 'This record type requires a CCS admin.');
  }
  assert.equal(app.calls.length, 0);
  const created = await app.invoke({ entity, op: 'create', data: { builder_product_id: 'builder-1' } });
  assert.equal(created.status, 200);
  const id = created.body.record.id;
  const patch = (updated_date, fields) => app.invoke({
    entity, op: 'updateMany', id, query: { id, updated_date }, update: { $set: fields },
  });
  let version = app.stores[entity].find((row) => row.id === id).updated_date;
  assert.equal((await patch(version, { group_name: 'group' })).status, 200);
  version = app.stores[entity].find((row) => row.id === id).updated_date;
  assert.equal((await patch(version, { builder_product_id: 'builder-1' })).status, 200);
  version = app.stores[entity].find((row) => row.id === id).updated_date;
  for (const builder_product_id of ['builder-2', '', null, 1]) {
    assert.equal((await patch(version, { builder_product_id })).status, 403);
    assert.equal(app.stores[entity].find((row) => row.id === id).builder_product_id, 'builder-1');
  }
  assert.equal((await app.invoke({ entity, op: 'deleteMany', query: { id, updated_date: version } })).status, 200);

  const adminCatalog = await app.invoke({ entity, op: 'create', data: { group_name: 'catalog' } }, 'admin');
  assert.equal(adminCatalog.status, 200);
  const catalogId = adminCatalog.body.record.id;
  const catalogVersion = adminCatalog.body.record.updated_date;
  const catalogPatch = { entity, op: 'updateMany', id: catalogId, query: { id: catalogId, updated_date: catalogVersion }, update: { $set: { group_name: 'new' } } };
  assert.equal((await app.invoke(catalogPatch)).status, 403);
  assert.equal((await app.invoke({ entity, op: 'deleteMany', query: { id: catalogId, updated_date: catalogVersion } })).status, 403);
  assert.equal((await app.invoke(catalogPatch, 'admin')).status, 200);
  let newVersion = app.stores[entity].find((row) => row.id === catalogId).updated_date;
  assert.equal((await app.invoke({
    entity, op: 'updateMany', id: catalogId, query: { id: catalogId, updated_date: newVersion },
    update: { $set: { builder_product_id: 'builder-2' } },
  }, 'admin')).status, 200);
  newVersion = app.stores[entity].find((row) => row.id === catalogId).updated_date;
  assert.equal((await app.invoke({ entity, op: 'deleteMany', query: { id: catalogId, updated_date: newVersion } }, 'admin')).status, 200);
  const missing = { id: 'missing', updated_date: 'v1' };
  assert.equal((await app.invoke({ entity, op: 'updateMany', id: missing.id, query: missing, update: { $set: {} } })).status, 404);
  assert.equal((await app.invoke({ entity, op: 'deleteMany', query: missing })).status, 404);
  assert.equal((await app.invoke({ entity, op: 'delete', id: missing.id }, 'admin')).status, 403);
}

{
  const app = fixture();
  for (const entity of builderEntities) {
    const created = await app.invoke({ entity, op: 'create', data: { builder_product_id: 'parent' } });
    assert.equal(created.status, 200, `${entity} create`);
    const { id, updated_date } = created.body.record;
    assert.equal((await app.invoke({ entity, op: 'update', id, data: {} })).status, 403, `${entity} update`);
    assert.equal((await app.invoke({ entity, op: 'delete', id })).status, 403, `${entity} delete`);
    assert.equal((await app.invoke({ entity, op: 'filter', query: { builder_product_id: 'parent' } })).body.items.length, 1);
    const patched = await app.invoke({ entity, op: 'updateMany', id, query: { id, updated_date }, update: { $set: { notes: 'x' } } });
    assert.equal(patched.status, 200, `${entity} updateMany`);
    const version = app.stores[entity][0].updated_date;
    const removed = await app.invoke({ entity, op: 'deleteMany', query: { id, updated_date: version, builder_product_id: 'parent' } });
    assert.equal(removed.body.result.deleted, 1, `${entity} deleteMany`);
  }
  for (const op of ['create', 'update', 'updateMany', 'delete']) {
    assert.equal((await app.invoke({ entity: 'BuilderPriceRevision', op })).status, 403, op);
  }
  app.stores.BuilderPriceRevision.push({ id: 'rev', updated_date: 'v1', builder_product_id: 'parent' });
  assert.equal((await app.invoke({ entity: 'BuilderPriceRevision', op: 'filter', query: { builder_product_id: 'parent' } })).body.items.length, 1);
  assert.equal((await app.invoke({ entity: 'BuilderPriceRevision', op: 'deleteMany', query: { id: 'rev', updated_date: 'v1', builder_product_id: 'parent' } })).body.result.deleted, 1);
}

{
  const app = fixture();
  const row = (await app.invoke({ entity: 'QuickProduct', op: 'create', data: { name: 'x', builder_product_id: 'p' } })).body.record;
  const filter = (query, extra = {}) => app.invoke({ entity: 'QuickProduct', op: 'filter', query, ...extra });
  assert.equal((await filter({ name: 'x' })).body.items[0].id, row.id);
  assert.equal(app.calls.at(-1).limit, 1000);
  assert.equal((await filter({})).body.items[0].id, row.id);
  assert.equal((await app.invoke({ entity: 'QuickProduct', op: 'filter' })).body.items[0].id, row.id);
  assert.equal((await filter({ name: 'a'.repeat(3989) })).status, 200);
  assert.equal((await filter({ name: 'a'.repeat(3990) })).status, 400);
  assert.equal((await filter({ name: 'é'.repeat(2000) })).status, 400);
  await filter({ name: 'x' }, { sort: '-created_date', limit: 9999 });
  assert.equal(app.calls.at(-1).limit, 1000);
  assert.equal(app.calls.at(-1).sort, '-created_date');
  await filter({ name: 'x' }, { limit: -1 });
  assert.equal(app.calls.at(-1).limit, 1000);
  for (const [query, extra] of [
    [null, {}], [[], {}], [{ $or: 'x' }, {}], [{ name: { $ne: 'x' } }, {}], [{ name: ['x'] }, {}],
    [{ name: null }, {}], [{ name: 'x' }, { sort: 'bad sort' }], [{ name: 'x' }, { limit: 1.5 }],
  ]) assert.equal((await filter(query, extra)).status, 400);
  assert.equal((await app.invoke({ entity: 'GlobalSettings', op: 'filter', query: { x: 'y' } })).status, 403);
  assert.equal((await app.invoke({ entity: 'QuickProduct', op: 'filter', query: { name: 'x' } }, '')).status, 401);
  for (const query of [
    { id: row.id }, { id: row.id, updated_date: row.updated_date, builder_product_id: {} },
    { id: row.id, updated_date: row.updated_date, builder_product_id: [] },
  ]) assert.equal((await app.invoke({ entity: 'QuickProduct', op: 'deleteMany', query })).status, 400);
  assert.equal((await app.invoke({ entity: 'QuickProduct', op: 'deleteMany', query: { id: row.id, updated_date: row.updated_date, builder_product_id: 'p' } })).body.result.deleted, 1);
}

{
  const app = fixture();
  assert.equal((await app.invoke({ entity: 'FoundationProject', op: 'create' }, '')).status, 401);
  for (const entity of ['GlobalSettings', 'Customer', '__proto__', 'constructor']) {
    const denied = await app.invoke({ entity, op: 'create', data: {} });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error, 'This record type cannot be written here.');
  }
  for (const entity of projectEntities) {
    const created = await app.invoke({ entity, op: 'create', data: { project_name: ['Synthetic'],
      id: 'injected', created_date: 'fake', updated_date: 'fake', created_by: 'fake' } });
    assert.equal(created.status, 200, entity);
    assert.equal(created.body.record.project_name, 'Synthetic');
    assert.notEqual(created.body.record.id, 'injected');
    assert.equal(Object.hasOwn(created.body.record, 'created_date'), false);
    assert.equal(Object.hasOwn(created.body.record, 'created_by'), false);
    assert.notEqual(created.body.record.updated_date, 'fake');
    const { id, updated_date } = created.body.record;
    const patched = await app.invoke({ entity, op: 'updateMany', id, query: { id, updated_date },
      update: { $set: { project_name: ['Revised'], id: 'ignored', created_date: 'ignored', updated_date: 'ignored', created_by: 'ignored' } } });
    assert.equal(patched.status, 200, entity);
    assert.equal(patched.body.result.updated, 1);
    assert.equal(app.stores[entity][0].project_name, 'Revised');
    assert.equal(app.stores[entity][0].id, id);
    const update = await app.invoke({ entity, op: 'update', id, data: { project_name: 'Updated' } });
    assert.equal(update.status, 200, entity);
    assert.equal(update.body.record.project_name, 'Updated');
    const removed = await app.invoke({ entity, op: 'delete', id });
    assert.equal(removed.status, 200, entity);
    assert.equal(removed.body.deleted, true);
    assert.equal(app.stores[entity].length, 0);
    const second = await app.invoke({ entity, op: 'create', data: { project_name: 'Conditional delete' } });
    const query = { id: second.body.record.id, updated_date: second.body.record.updated_date, project_name: 'Conditional delete' };
    const conditional = await app.invoke({ entity, op: 'deleteMany', query });
    assert.deepEqual(conditional, { status: 200, body: { success: true, result: { deleted: 1 } } });
    assert.deepEqual(app.calls.at(-1), { entity, op: 'deleteMany', query });
    assert.equal(app.stores[entity].length, 0);
  }
}

{
  const app = fixture();
  const made = await app.invoke({ entity: 'FoundationProject', op: 'create', data: { project_name: 'Synthetic' } });
  const { id, updated_date } = made.body.record;
  const request = (query, update, bodyId = id) => app.invoke({
    entity: 'FoundationProject', op: 'updateMany', id: bodyId, query, update,
  });
  for (const [query, update, bodyId] of [
    [{ id }, { $set: { project_name: 'x' } }, id],
    [{ id, updated_date, extra: 'x' }, { $set: { project_name: 'x' } }, id],
    [{ id: 'different', updated_date }, { $set: { project_name: 'x' } }, id],
    [{ id, updated_date }, { $inc: { total_cost: 1 } }, id],
    [{ id, updated_date }, { $set: { project_name: 'x' }, $unset: { notes: 1 } }, id],
    [{ id, updated_date }, { $set: [] }, id],
    [{ id, updated_date }, { $set: { nested: { $set: 1 } } }, id],
  ]) assert.equal((await request(query, update, bodyId)).status, 400);
  assert.equal((await app.invoke({ entity: 'CNCProject', op: 'create', data: { nested: [{ $where: 'x' }] } })).status, 400);
  assert.equal((await app.invoke({ entity: 'CNCProject', op: 'create', data: { notes: 'x'.repeat(200001) } })).status, 400);
  assert.equal((await request({ id, updated_date }, { $set: { notes: 'x'.repeat(200001) } })).status, 400);
  assert.equal((await app.invoke({ entity: 'FoundationProject', op: 'update', id, expected_updated_date: 'stale', data: { notes: 'x' } })).status, 409);
  const stale = await request({ id, updated_date: 'stale' }, { $set: { project_name: 'x' } });
  assert.equal(stale.body.result.updated, 0);
  const deleteCalls = app.calls.filter((call) => call.op === 'deleteMany').length;
  for (const query of [{ id }, { updated_date }, { id, updated_date, $or: [] }, { id, updated_date, nested: { $ne: 'x' } }, []]) {
    assert.equal((await app.invoke({ entity: 'FoundationProject', op: 'deleteMany', query })).status, 400);
  }
  assert.equal(app.calls.filter((call) => call.op === 'deleteMany').length, deleteCalls);
  assert.equal(app.stores.FoundationProject.length, 1);
}

{
  const calls = [];
  let token = 'staff', reads = 0, badFreshResponse = false;
  const invokeFleet = async (name, payload) => {
    calls.push({ name, payload: copy(payload) });
    if (name === 'staffDataRead') {
      reads++;
      if (payload.entities) return { status: 200, data: { entities: Object.fromEntries(payload.entities.map((item) => [item.entity, [{ id: 'read' }]])) } };
      return { status: 200, data: { item: { id: payload.id }, items: [{ id: 'read' }] } };
    }
    return { status: 200, data: { record: { id: payload.id || 'created' }, result: { updated: 1 }, deleted: true,
      ...(payload.op === 'filter' ? { items: badFreshResponse ? null : [{ id: 'fresh' }] } : {}) } };
  };
  const imports = {
    '@/components/fleet/fleetInvoke': { invokeFleet, isFleetCoolingDown: () => false },
    '@/components/auth/EmailGate': { getSessionToken: () => token },
    '@/api/rateLimitCooldown': { noteRateLimit: () => {} },
    // staffEntities gained the kiosk-device auth fallback after this harness was
    // written; the harness always has a session token, so the key read is inert.
    '@/components/kiosk/kioskClient': { readKioskKey: () => '' },
  };
  const proxySource = transformSync(readFileSync('src/components/staff/staffEntities.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const proxyModule = { exports: {} };
  runInNewContext(proxySource, {
    require: (name) => { if (!imports[name]) throw new Error(`Unexpected import ${name}`); return imports[name]; },
    module: proxyModule, exports: proxyModule.exports, console, setTimeout, setInterval, clearInterval,
  });
  const { staffEntities } = proxyModule.exports;
  for (const entity of projectEntities) {
    const proxy = staffEntities[entity];
    for (const method of ['get', 'filter', 'filterFresh', 'list', 'create', 'update', 'updateMany', 'delete', 'deleteMany']) {
      assert.equal(typeof proxy[method], 'function', `${entity}.${method}`);
    }
    assert.equal((await proxy.create({ project_name: 'x' })).id, 'created');
    assert.equal((await proxy.update('p', { project_name: 'y' })).id, 'p');
    assert.equal((await proxy.updateMany({ id: 'p', updated_date: 'v' }, { $set: { project_name: 'z' } })).updated, 1);
    assert.equal(await proxy.delete('p'), true);
    assert.ok(calls.slice(-4).every((call) => call.name === 'estimatorProjectWrite' && call.payload.entity === entity));
    assert.deepEqual(calls.at(-2).payload, { entity, op: 'updateMany', id: 'p', query: { id: 'p', updated_date: 'v' }, update: { $set: { project_name: 'z' } } });
  }
  await staffEntities.Inventory.create({ size: 'x' });
  assert.equal(calls.at(-1).name, 'staffEntityWrite');
  await staffEntities.CNCProject.deleteMany({ id: 'p', updated_date: 'v' });
  assert.equal(calls.at(-1).name, 'estimatorProjectWrite');
  assert.deepEqual(calls.at(-1).payload, { entity: 'CNCProject', op: 'deleteMany', query: { id: 'p', updated_date: 'v' } });
  await staffEntities.GeneralTask.deleteMany({ id: 'p', updated_date: 'v' });
  assert.equal(calls.at(-1).name, 'staffEntityWrite');
  await staffEntities.FoundationInventory.create({});
  assert.equal(calls.at(-1).name, 'staffEntityWrite');
  assert.equal((await staffEntities.QuickProductCategory.filterFresh({ category_name: 'test' }))[0].id, 'fresh');
  assert.equal(calls.at(-1).name, 'estimatorProjectWrite');
  const libraryReads = [];
  for (const entity of ['PartTemplate', 'QuickProduct', 'QuickProductCategory']) {
    token = 'alice';
    const aliceRead = staffEntities[entity].list('name', 10);
    token = 'bob';
    const bobRead = staffEntities[entity].list('name', 10);
    await Promise.all([aliceRead, bobRead]);
    libraryReads.push(...calls.slice(-2));
  }
  assert.deepEqual(libraryReads.map((call) => call.payload.session_token), ['alice', 'bob', 'alice', 'bob', 'alice', 'bob']);
  assert.ok(libraryReads.every((call) => call.name === 'staffDataRead'));
  token = 'staff';
  for (const entity of ['PartTemplate', 'QuickProduct', 'QuickProductCategory']) {
    const beforeLibraryReads = reads;
    await staffEntities[entity].list('name', 10);
    await staffEntities[entity].list('name', 10);
    await staffEntities[entity].filter({ key: 'x' });
    await staffEntities[entity].filter({ key: 'x' });
    assert.equal(reads - beforeLibraryReads, 4, `${entity} reads bypass client cache`);
  }
  for (const entity of [...Object.keys(adminEntityOps), 'ChannelLetterInstallEquipment']) {
    await staffEntities[entity].create({});
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} create routing`);
    await staffEntities[entity].update('p', {});
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} update routing`);
    await staffEntities[entity].updateMany({ id: 'p', updated_date: 'v' }, { $set: {} });
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} updateMany routing`);
    await staffEntities[entity].delete('p');
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} delete routing`);
    await staffEntities[entity].deleteMany({ id: 'p', updated_date: 'v' });
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} deleteMany routing`);
    assert.equal((await staffEntities[entity].filterFresh({ id: 'p' }))[0].id, 'fresh');
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite', `${entity} fresh filter routing`);
  }
  for (const entity of [...builderEntities, 'BuilderPriceRevision']) {
    const proxy = staffEntities[entity];
    await proxy.create({});
    await proxy.update('p', {});
    await proxy.updateMany({ id: 'p', updated_date: 'v' }, { $set: {} });
    await proxy.delete('p');
    await proxy.deleteMany({ id: 'p', updated_date: 'v' });
    assert.ok(calls.slice(-5).every((call) => call.name === 'estimatorProjectWrite' && call.payload.entity === entity));
    assert.equal((await staffEntities[entity].filterFresh({ key: 'x' }, '-created_date', 10))[0].id, 'fresh');
    assert.equal(calls.at(-1).name, 'estimatorProjectWrite');
    assert.equal(calls.at(-1).payload.op, 'filter');
  }
  badFreshResponse = true;
  await assert.rejects(() => staffEntities.BuilderProduct.filterFresh({ key: 'x' }), /did not return a record list/);
  badFreshResponse = false;
  const beforeFresh = calls.length;
  await staffEntities.FoundationProject.filterFresh({ key: 'x' });
  await staffEntities.FoundationProject.filterFresh({ key: 'x' });
  assert.equal(calls.length - beforeFresh, 2);
  assert.ok(calls.slice(-2).every((call) => call.name === 'estimatorProjectWrite' && call.payload.op === 'filter'));
  const beforeFallback = reads;
  assert.equal((await staffEntities.AllInOneEstimate.filterFresh({ id: 'estimate' }))[0].id, 'read');
  assert.equal(reads, beforeFallback + 1);
  assert.equal(calls.at(-1).name, 'staffDataRead');
  reads = 0;
  await staffEntities.FoundationProject.filter({ project_name: 'x' });
  await staffEntities.FoundationProject.filter({ project_name: 'x' });
  assert.equal(reads, 1);
  await staffEntities.FoundationProject.create({ project_name: 'x' });
  await staffEntities.FoundationProject.filter({ project_name: 'x' });
  assert.equal(reads, 2);
  token = '';
  await assert.rejects(() => staffEntities.FoundationProject.create({}), /Sign-in required/);
  await assert.rejects(() => staffEntities.FoundationProject.filterFresh({ id: 'p' }), /Sign-in required/);
  await assert.rejects(() => staffEntities.AllInOneEstimate.filterFresh({ id: 'p' }), /Sign-in required/);
}

{
  const source = transformSync(readFileSync('src/components/estimator/idempotentEntityCreate.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const module = { exports: {} };
  runInNewContext(source, {
    require: () => ({ deleteEntityIfUnchanged: async () => { throw new Error('unexpected delete'); } }),
    module, exports: module.exports, console, setTimeout,
  });
  let freshReads = 0;
  const rows = [];
  const entity = {
    async filter() { throw new Error('cached filter must not be used'); },
    async filterFresh(query) { freshReads++; return rows.filter((row) => row.idempotency_key === query.idempotency_key); },
    async create(data) { const row = { ...data, id: 'created' }; rows.push(row); return row; },
  };
  const record = await module.exports.ensureIdempotentEntityCreate({ entity, key: 'key', data: { name: 'test' } });
  assert.equal(record.id, 'created');
  assert.equal(freshReads, 2);
  assert.equal((await module.exports.ensureIdempotentEntityCreate({ entity, key: 'key', data: { name: 'test' } })).id, 'created');
  assert.equal(freshReads, 3);
  const recoveredRows = [];
  const recovered = {
    async filter() { throw new Error('cached filter must not be used'); },
    async filterFresh() { return recoveredRows; },
    async create(data) { recoveredRows.push({ ...data, id: 'landed' }); throw new Error('response lost'); },
  };
  assert.equal((await module.exports.ensureIdempotentEntityCreate({ entity: recovered, key: 'lost', data: { name: 'test' } })).id, 'landed');
  const fallbackRows = [];
  const fallback = {
    filterFresh: true,
    async filter() { return fallbackRows; },
    async create(data) { const row = { ...data, id: 'fallback' }; fallbackRows.push(row); return row; },
  };
  assert.equal((await module.exports.ensureIdempotentEntityCreate({ entity: fallback, key: 'fallback', data: {} })).id, 'fallback');
}

{
  for (const [file, name, data] of [
    ['builderPartGroupPersistence.js', 'createBuilderPartGroupWithRecovery', { builder_product_id: 'bp', group_key: 'group' }],
    ['builderPartPersistence.js', 'createBuilderPartWithRecovery', { builder_product_id: 'bp', part_key: 'part' }],
    ['builderProductPersistence.js', 'createBuilderProductWithRecovery', { estimate_id: 'e', estimate_line_id: 'line' }],
  ]) {
    const source = transformSync(readFileSync(`src/components/estimator/builder/${file}`, 'utf8'), { loader: 'js', format: 'cjs' }).code;
    const module = { exports: {} };
    runInNewContext(source, { module, exports: module.exports, console, setTimeout });
    const rows = [];
    let freshReads = 0;
    const entity = {
      async filter() { throw new Error('cached filter must not be used'); },
      async filterFresh() { freshReads++; return rows; },
      async create(payload) { const row = { ...payload, id: 'created' }; rows.push(row); return row; },
    };
    const result = await module.exports[name]({ entity, data, settleMs: 0 });
    assert.equal(result.record.id, 'created');
    assert.equal(freshReads, 2, file);
  }
}

{
  const source = transformSync(readFileSync('src/components/estimator/parts/partTemplateService.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const module = { exports: {} };
  let existing = true, familyReads = 0, freshReads = 0;
  const part = { id: 'part', updated_date: 'v1', part_name: 'Synthetic' };
  const templateEntity = {
    async filter() { throw new Error('cached identity filter must not be used'); },
    async filterFresh(query) {
      freshReads++;
      return existing ? [{ id: 'old', idempotency_key: query.idempotency_key, template_version: 3 }] : [];
    },
  };
  const imports = {
    '@/components/auth/EmailGate': { getSessionUser: () => null },
    '@/components/estimator/products/libraryOwnership': { canSeeLibraryItem: () => true },
    '@/components/estimator/products/snapshotUtils': { cloneSnapshot: copy },
    '@/components/estimator/parts/partPackageService': { addPartPackageToProduct: () => {} },
    '@/components/estimator/builder/builderMutationRecovery': { builderMutationHash: () => 'hash' },
    '@/components/estimator/products/reusableSaveIdempotency': { ensureReusableRecord: async (options) => options.data },
    '@/components/estimator/loadAllEntityRows': { loadAllEntityRows: async () => { familyReads++; return [{ template_version: 3 }]; } },
    '@/components/staff/staffEntities': { staffEntities: { BuilderPart: { get: async () => part }, PartTemplate: templateEntity } },
  };
  runInNewContext(source, {
    require: (name) => { if (!imports[name]) throw new Error(`Unexpected import ${name}`); return imports[name]; },
    module, exports: module.exports, console,
  });
  assert.equal((await module.exports.savePartTemplate({ part })).template_version, 3);
  assert.equal(familyReads, 0);
  existing = false;
  assert.equal((await module.exports.savePartTemplate({ part })).template_version, 4);
  assert.equal(freshReads, 2);
  assert.equal(familyReads, 1);
}

{
  const app = fixture();
  const pending = {
    kind: 'builder_blank_product_insert', key: 'insert-key', estimate_id: 'estimate-1',
    estimate_line_id: 'line-1', source_entity: 'FoundationProject', source_recovery_tag: 'synthetic-tag',
    source_create_data: { project_name: 'Synthetic foundation' }, source_original_notes: '',
    product_name: 'Synthetic foundation', builder_name: 'Foundation', is_custom: false,
  };
  const estimate = { id: 'estimate-1', updated_date: 'e1', line_items: [
    { line_id: 'line-1', price_acceptance_pending: pending },
  ] };
  const calls = [];
  const rowList = (entity, query = {}) => (entity === 'AllInOneEstimate' ? [estimate] : app.stores[entity] || [])
    .filter((row) => Object.entries(query).every(([key, value]) => row[key] === value)).map(copy);
  const invokeFleet = async (name, payload) => {
    calls.push({ name, payload: copy(payload) });
    if (name === 'staffDataRead') {
      if (payload.entities) return { status: 200, data: { entities: Object.fromEntries(payload.entities.map((item) =>
        [item.entity, rowList(item.entity, item.query)])) } };
      return { status: 200, data: { item: rowList(payload.entity).find((row) => row.id === payload.id) || null } };
    }
    assert.equal(name, 'estimatorProjectWrite');
    const result = await app.invoke(payload);
    if (result.status !== 200) throw new Error(result.body.error);
    return { status: 200, data: result.body };
  };
  const proxyImports = {
    '@/components/fleet/fleetInvoke': { invokeFleet, isFleetCoolingDown: () => false },
    '@/components/auth/EmailGate': { getSessionToken: () => 'staff' },
    '@/api/rateLimitCooldown': { noteRateLimit: () => {} },
    // staffEntities gained the kiosk-device auth fallback after this harness was
    // written; the harness always has a session token, so the key read is inert.
    '@/components/kiosk/kioskClient': { readKioskKey: () => '' },
  };
  const proxySource = transformSync(readFileSync('src/components/staff/staffEntities.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const proxyModule = { exports: {} };
  runInNewContext(proxySource, {
    require: (name) => { if (!proxyImports[name]) throw new Error(`Unexpected proxy import ${name}`); return proxyImports[name]; },
    module: proxyModule, exports: proxyModule.exports, console, setTimeout, setInterval, clearInterval,
  });
  const { staffEntities } = proxyModule.exports;
  let failPermitBuilderOnce = true;
  const permitInvocations = [];
  const serviceImports = {
    '@/api/base44Client': { base44: { functions: { invoke: async (name, payload) => {
      assert.equal(name, 'permitFeeAction');
      permitInvocations.push(copy(payload));
      return { data: { success: true, project: { id: 'permit-1', estimate_id: estimate.id, total_cost: 0 } } };
    } } } },
    '@/components/auth/EmailGate': { getSessionToken: () => 'staff' },
    '@/components/estimator/builder/builderService': { ensureBuilderProductForLine: async ({ line, sourceProjectOverride }) => {
      if (line.module_key === 'permitting') {
        assert.equal(sourceProjectOverride.id, 'permit-1');
        assert.equal(estimate.line_items.find((row) => row.line_id === line.line_id).project_id, 'permit-1');
        if (failPermitBuilderOnce) {
          failPermitBuilderOnce = false;
          throw new Error('Simulated interrupted Builder setup');
        }
      }
      return { builderProduct: { id: 'builder-1' }, line: { ...line, builder_product_id: 'builder-1' } };
    } },
    '@/components/estimator/builder/builderMutationRecovery': {
      builderMutationHash: () => 'hash', pendingBuilderMutation: (line) => line?.price_acceptance_pending?.key ? line.price_acceptance_pending : null,
      recoveryPatchDiffers: () => false,
    },
    '@/components/estimator/estimateMutationGuard': { assertEstimateProductMutationAllowed: async () => {} },
    '@/components/estimator/estimatePersistence': {
      expectedEstimateFields: () => ({}), replaceEstimateFieldsIfUnchanged: async ({ nextFields }) => {
        Object.assign(estimate, copy(nextFields));
        return copy(estimate);
      },
    },
    '@/components/estimator/builder/builderEntityPersistence': {
      expectedBuilderEntityFields: () => ({}), expectedEntityFields: () => ({}),
      replaceBuilderEntityFieldsIfUnchanged: async () => { throw new Error('Unexpected custom builder update'); },
      replaceEntityFieldsIfUnchanged: async ({ entity, id, expectedUpdatedAt, nextFields }) => {
        await entity.updateMany({ id, updated_date: expectedUpdatedAt }, { $set: nextFields });
        return entity.get(id);
      },
    },
    '@/components/staff/staffEntities': { staffEntities },
  };
  const serviceSource = transformSync(readFileSync('src/components/estimator/products/blankProductService.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const serviceModule = { exports: {} };
  runInNewContext(serviceSource, {
    require: (name) => { if (!serviceImports[name]) throw new Error(`Unexpected service import ${name}`); return serviceImports[name]; },
    module: serviceModule, exports: serviceModule.exports, console, setTimeout,
  });
  const result = await serviceModule.exports.resumeBlankProductInsertion({ estimateId: estimate.id, lineId: 'line-1' });
  assert.equal(result.sourceProject.id, app.stores.FoundationProject[0].id);
  assert.equal(result.sourceProject.notes, '');
  assert.equal(result.line.project_id, result.sourceProject.id);
  assert.equal(result.line.builder_product_id, 'builder-1');
  assert.deepEqual(calls.filter((call) => call.name === 'estimatorProjectWrite').map((call) => call.payload.op), ['filter', 'create', 'filter', 'updateMany']);

  const addPermit = () => serviceModule.exports.addBlankProduct({
    estimateId: estimate.id, moduleKey: 'permitting', sourceEntity: 'PermitFeeProject',
    productName: 'Synthetic permits', builderName: 'Permits & Fees', expectedEstimateUpdatedAt: 'e1',
  });
  estimate.status = 'sent';
  await assert.rejects(addPermit(), /unconverted draft or calculated/);
  assert.equal(estimate.line_items.length, 1);
  estimate.status = 'draft';
  await assert.rejects(addPermit(), /Simulated interrupted Builder setup/);
  const permitLine = estimate.line_items.find((row) => row.module_key === 'permitting');
  assert.equal(permitLine.price_acceptance_pending.source_project_id, 'permit-1');
  const resumed = await serviceModule.exports.resumeBlankProductInsertion({ estimateId: estimate.id, lineId: permitLine.line_id });
  assert.equal(resumed.line.project_id, 'permit-1');
  assert.equal(resumed.line.builder_product_id, 'builder-1');
  assert.equal(resumed.line.price_acceptance_pending.key, undefined);
  assert.equal(permitInvocations.length, 2);
  for (const payload of permitInvocations) assert.deepEqual(payload, {
    action: 'provision_project', session_token: 'staff', estimate_id: estimate.id,
    line_id: permitLine.line_id, expected_estimate_updated_date: 'e1',
  });
  assert.equal(calls.some(({ payload }) => payload.entity === 'PermitFeeProject'), false);
}

{
  const inventoryEntities = [
    'FoundationInventory', 'ChannelLetterInstallEquipment', 'DimensionalLetterMaterial', 'ChannelLetterInstallInventory',
    'VinylInventory', 'SignLightingInventory', 'SignHardwareInventory', 'LaborServiceInventory',
    'SignPartsSuppliesInventory', 'Inventory',
  ];
  const readerSource = readFileSync('base44/functions/staffDataRead/entry.ts', 'utf8');
  const staffList = readerSource.split('const STAFF_READABLE = new Set([')[1].split(']);')[0];
  for (const name of inventoryEntities) assert.ok(staffList.includes(`'${name}'`), `${name} must be staff-readable`);
  const visited = [];
  const staffEntities = new Proxy({}, { get: (_target, name) => ({
    list: async () => {
      visited.push(name);
      return [{ id: `${name}-1`, name: 'Synthetic', size: 'Synthetic', material_type: name === 'Inventory' ? 'Aluminum' : 'pole',
        product_type: 'Angle', is_active: true }];
    },
  }) });
  const imports = {
    '@/components/staff/staffEntities': { staffEntities },
    '@/components/estimator/builder/partSync': { pricingSnapshot: (row) => row },
    '@/components/estimator/loadAllEntityRows': { loadAllEntityRows: ({ entity }) => entity.list() },
  };
  const catalogSource = transformSync(readFileSync('src/components/estimator/parts/partCatalog.js', 'utf8'), { loader: 'js', format: 'cjs' }).code;
  const catalogModule = { exports: {} };
  runInNewContext(catalogSource, {
    require: (name) => { if (!imports[name]) throw new Error(`Unexpected catalog import ${name}`); return imports[name]; },
    module: catalogModule, exports: catalogModule.exports, console,
  });
  const items = await catalogModule.exports.loadMasterPartCatalog();
  assert.deepEqual([...visited].sort(), [...inventoryEntities].sort());
  assert.ok(items.some((item) => item.entity === 'FoundationInventory'));
  assert.ok(items.some((item) => item.entity === 'Inventory'));
}

console.log('PASS estimatorProjectWrite authorization, CAS, proxy routing, blank-product recovery and inventory catalog');