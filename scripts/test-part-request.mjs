import assert from "node:assert/strict";
import { test } from "node:test";
import { runInventoryPartRequest } from "../base44/shared/inventoryPartRequest.mjs";
import { notifyInventoryPartRequest } from "../base44/shared/inventoryPartRequestNotifications.mjs";

const staff = { email: "Staff@example.test", role: "user", name: "Fixture Staff" };
const other = { email: "other@example.test", role: "user" };
const admin = { email: "admin@example.test", role: "admin" };
const proposed = { name: "Bracket", target_source_key: "sign_hardware", unit_type: "each", cost_per_unit: 0 };
const submission = { action: "submit", request_id: "synthetic-request-01", proposed };

function fixture() {
  const rows = [];
  let version = 0;
  const matches = (row, query) => Object.entries(query).every(([key, value]) => row[key] === value);
  const requests = {
    create: async (data) => {
      const row = { ...structuredClone(data), id: `r${rows.length}`, updated_date: String(++version) };
      rows.push(row);
      return structuredClone(row);
    },
    get: async (id) => structuredClone(rows.find((row) => row.id === id)),
    filter: async (query, sort, limit, offset = 0) =>
      structuredClone(rows.filter((row) => matches(row, query)).slice(offset, offset + limit)),
    updateMany: async (query, { $set }) => {
      const row = rows.find((item) => matches(item, query));
      if (!row) return { updated: 0 };
      Object.assign(row, $set, { updated_date: String(++version) });
      return { updated: 1 };
    },
  };
  const part = {
    id: "part", part_name: "Frozen bracket", unit: "each", frozen_unit_cost: 7.5, builder_product_id: "product",
    builder_sync_state: "manual_addon", inventory_link_state: "manual",
    builder_data: { one_off_part: { categoryKey: "sign_hardware", supplier: "Shop" } },
    price_evidence: [{ quoted_text: "Frozen quote", unit_cost_cents: 750 }],
  };
  const byId = (row) => ({
    get: async (id) => id === row.id ? structuredClone(row) : undefined,
    updateMany: async (query, { $set }) => {
      if (!matches(row, query)) return { updated: 0 };
      Object.assign(row, $set, { updated_date: String(++version) });
      return { updated: 1 };
    },
  });
  part.updated_date = "initial";
  const inventory = [{ id: "similar", item_name: "Frozen bracket mounting" }];
  const hardware = {
    list: async (sort, limit, offset) => structuredClone(inventory.slice(offset, offset + limit)),
    filter: async (query) => structuredClone(inventory.filter((row) => matches(row, query))),
    create: async (data) => {
      const row = { ...structuredClone(data), id: `inv${inventory.length}` };
      inventory.push(row);
      return structuredClone(row);
    },
    get: async (id) => structuredClone(inventory.find((row) => row.id === id)),
  };
  const entities = {
    InventoryPartRequest: requests, BuilderPart: byId(part), SignHardwareInventory: hardware,
    BuilderProduct: byId({ id: "product", estimate_id: "estimate" }),
    AllInOneEstimate: byId({ id: "estimate", line_items: [{ builder_product_id: "product" }] }),
  };
  return { rows, requests, part, inventory, hardware, entities, run: (body, user = staff) => runInventoryPartRequest({ entities, user, body }) };
}

test("standalone submit validates input, stamps the caller, and recovers a lost create response", async () => {
  const { run, rows, requests } = fixture();
  await assert.rejects(run(submission, null), { status: 401 });
  await assert.rejects(run({ ...submission, proposed: { ...proposed, cost_per_unit: "" } }), { status: 400 });
  await assert.rejects(run({ ...submission, proposed: { ...proposed, vendor_url: "javascript:void(0)" } }), { status: 400 });
  const original = requests.create;
  requests.create = async (data) => { await original(data); throw new Error("Lost response"); };
  const { request } = await run({ ...submission, status: "approved", requested_by_email: admin.email, price_evidence: [{ fake: true }] });
  assert.equal(request.status, "pending");
  assert.equal(request.requested_by_email, "staff@example.test");
  assert.equal(request.price_evidence, undefined);
  assert.equal(request.proposed.cost_per_unit, 0);
  assert.equal((await run(submission)).request.id, request.id);
  assert.equal(rows.length, 1);
});

test("linked request round trip preserves estimate pricing and routes scoped notices on retries", async () => {
  const { run, part, inventory, hardware } = fixture();
  const notices = new Map();
  const directory = { filter: async () => [{ ...admin, id: "reviewer" }] };
  const record = async (payload) => {
    const key = `${payload.recipient_email}:${payload.dedupe_key}`;
    if (!notices.has(key)) notices.set(key, payload);
    return { success: true, notification: { id: key } };
  };
  async function dispatch(body, user) {
    const result = await run(body, user);
    await notifyInventoryPartRequest({ action: body.action, result, directory, record });
    return result;
  }
  const submit = { ...submission, source_builder_part_id: part.id, estimate_id: "estimate" };
  const { request } = await dispatch(submit, staff);
  assert.equal((await dispatch(submit, staff)).request.id, request.id);
  const originalEvidence = structuredClone(part.price_evidence);
  assert.deepEqual(request.price_evidence, originalEvidence);
  assert.equal(notices.size, 1);
  const { id } = request;
  assert.deepEqual((await dispatch({ action: "list_pending" }, admin)).requests.map((row) => row.id), [id]);
  const edits = { id, proposed: { product_type: "bracket", cost_per_unit: 12 } };
  const { catalog } = await dispatch({ action: "preview_approval", ...edits }, admin);
  assert.equal(inventory.length, 1);
  const create = hardware.create;
  hardware.create = async (payload) => {
    await create(payload);
    throw new Error("Inventory create response interrupted");
  };
  const approve = { action: "approve", ...edits, expected_catalog: catalog };
  await assert.rejects(dispatch(approve, staff), { status: 403 });
  const approved = (await dispatch(approve, admin)).request;
  assert.equal((await dispatch(approve, admin)).request.created_inventory_id, approved.created_inventory_id);
  assert.equal(part.inventory_item_id, approved.created_inventory_id);
  assert.equal(part.inventory_item_name, "Frozen bracket"); // denormalized from the created catalog item, which takes the linked part's name
  assert.equal(inventory[1].cost_per_unit, 12);
  assert.equal(inventory.length, 2);
  assert.equal(part.frozen_unit_cost, 7.5);
  assert.equal(part.unit, "each");
  assert.deepEqual(part.price_evidence, originalEvidence);
  assert.equal((await dispatch({ action: "list_pending" }, admin)).requests.length, 0);
  const decision = [...notices.values()].find((row) => row.source_event === "inventory_request_approved");
  assert.equal(notices.size, 2);
  assert.equal(decision.recipient_email, staff.email.toLowerCase());
  const focusedId = new URL(decision.deep_link, "https://fixture.test").searchParams.get("inventory_request");
  assert.equal(focusedId, id);
  assert.deepEqual((await dispatch({ action: "list_mine", id: focusedId }, staff)).requests.map((row) => row.status), ["approved"]);
  assert.deepEqual((await dispatch({ action: "list_mine", id: focusedId }, other)).requests, []);
});

test("linked submit uses the active Part snapshot and reuses pending requests without exposing other requesters", async () => {
  const { run, rows, part } = fixture();
  const linked = { ...submission, source_builder_part_id: "part" };
  await assert.rejects(run({ ...linked, estimate_id: "wrong" }), { status: 409 });
  const { request } = await run(linked);
  assert.equal(request.estimate_id, "estimate");
  assert.equal(request.proposed.name, part.part_name);
  assert.equal(request.proposed.cost_per_unit, part.frozen_unit_cost);
  assert.deepEqual(request.price_evidence, part.price_evidence);
  assert.equal((await run({ ...linked, request_id: "synthetic-request-02" })).request.id, request.id);
  await assert.rejects(run(linked, other), { status: 409 });
  assert.equal(rows.length, 1);
});

test("list and decision authorization keep requester and admin scopes distinct", async () => {
  const { run } = fixture();
  const { request: { id } } = await run(submission);
  assert.equal((await run({ action: "list_mine", requested_by_email: staff.email }, other)).requests.length, 0);
  assert.equal((await run({ action: "list_mine" })).requests.length, 1);
  const linked = await run({ ...submission, request_id: "linked-request-0001", source_builder_part_id: "part" });
  assert.deepEqual((await run({ action: "list_mine", source_builder_part_id: "part" })).requests.map((row) => row.id), [linked.request.id]);
  assert.equal((await run({ action: "list_mine", source_builder_part_id: "part" }, other)).requests.length, 0);
  await assert.rejects(run({ action: "list_pending" }), { status: 403 });
  assert.equal((await run({ action: "list_pending" }, admin)).requests.length, 2);
  await assert.rejects(run({ action: "reject", id, decision_note: "Existing item" }), { status: 403 });
  await assert.rejects(run({ action: "reject", id }, admin), { status: 400 });
  await assert.rejects(run({ action: "withdraw", id }, other), { status: 404 });
  assert.equal((await run({ action: "withdraw", id })).request.status, "withdrawn");
  await assert.rejects(run({ action: "reject", id, decision_note: "Existing item" }, admin), { status: 409 });
});

test("rejection loses cleanly to a competing withdrawal", async () => {
  const { run, requests, rows } = fixture();
  const { request: { id } } = await run(submission);
  requests.updateMany = async () => {
    Object.assign(rows[0], { status: "withdrawn", updated_date: "competing-version" });
    return { updated: 0 };
  };
  await assert.rejects(run({ action: "reject", id, decision_note: "Existing item" }, admin), { status: 409 });
  assert.equal(rows[0].status, "withdrawn");
});

test("admin previews are read-only and stale catalog values cannot be approved", async () => {
  const { run, rows, inventory } = fixture();
  const submitted = await run({ ...submission, source_builder_part_id: "part" });
  const id = submitted.request.id;
  const proposed = { product_type: "bracket", cost_per_unit: 12 };
  await assert.rejects(run({ action: "review", id }), { status: 403 });
  await assert.rejects(run({ action: "preview_approval", id, proposed }), { status: 403 });
  const review = await run({ action: "review", id }, admin);
  assert.equal(review.unit_mode, "per_piece");
  assert.equal(Object.keys(review.options).length, 10);
  assert.equal(review.duplicate_hints[0].id, "similar");
  const preview = await run({ action: "preview_approval", id, proposed }, admin);
  assert.equal(preview.catalog.cost_per_unit, 12);
  assert.equal(rows[0].approval_pending, undefined);
  assert.equal(inventory.length, 1);
  const approve = { action: "approve", id, proposed, expected_catalog: preview.catalog };
  await assert.rejects(run({ ...approve, proposed: { ...proposed, cost_per_unit: 15 } }, admin), { status: 409 });
  assert.equal(rows[0].approval_pending, undefined);
  assert.equal((await run(approve, admin)).request.status, "approved");
  assert.equal(inventory.length, 2);
});

test("Hardware approval recovers one create, returns duplicate hints, and never reprices the Part", async () => {
  const { run, part, inventory, hardware, entities } = fixture();
  const submitted = await run({ ...submission, source_builder_part_id: "part" });
  assert.equal(submitted.duplicate_hints[0].id, "similar");
  const request = submitted.request;
  const approve = { action: "approve", id: request.id, proposed: { product_type: "bracket", cost_per_unit: 12 } };
  await assert.rejects(run(approve), { status: 403 });
  await assert.rejects(run({ ...approve, proposed: { target_source_key: "concrete_stone" } }, admin), { status: 400 });
  const create = hardware.create;
  hardware.create = async (data) => { await create(data); throw new Error("Lost inventory response"); };
  const update = entities.BuilderPart.updateMany;
  entities.BuilderPart.updateMany = async () => { throw new Error("Interrupted before link"); };
  await assert.rejects(run(approve, admin), /Interrupted before link/);
  await assert.rejects(run({ action: "withdraw", id: request.id }), { status: 409 });
  entities.BuilderPart.updateMany = update;
  const { request: approved, duplicate_hints } = await run(approve, admin);
  assert.equal(approved.status, "approved");
  assert.equal(approved.created_inventory_id, "inv1");
  assert.equal(duplicate_hints[0].id, "similar");
  assert.equal(inventory.length, 2);
  assert.equal(inventory[1].cost_per_unit, 12);
  assert.equal(part.inventory_item_id, "inv1");
  assert.equal(part.inventory_link_state, "manual");
  assert.equal(part.manual_cost_override, true);
  assert.equal(part.frozen_unit_cost, 7.5);
  assert.equal((await run(approve, admin)).request.created_inventory_id, "inv1");
  assert.equal(inventory.length, 2);
});

test("installation catalogs require explicit rental and applicability inputs and write the matching rate", async () => {
  for (const [source, entityName, nameField, edits, extra, invalid, expected] of [
    ["equipment", "ChannelLetterInstallEquipment", "equipment_name", { product_type: "boom_lift", unit_type: "day" },
      { ownership: "rented", delivery_pickup_cost: 0 }, { ownership: "owned" },
      { pricing_mode: "per_day", cost_per_day: 60, delivery_pickup_cost: 0, is_default_for_height: false }],
    ["supplies", "ChannelLetterInstallInventory", "item_name", { unit_type: "per_raceway_foot" },
      { applies_to: "raceway" }, { applies_to: "all" },
      { pricing_mode: "per_raceway_foot", cost_per_foot: 60, applies_to_list: ["raceway"], is_default: false }],
  ]) {
    const { run, entities, part, rows } = fixture();
    const catalog = [{ id: "similar", [nameField]: part.part_name }];
    entities[entityName] = {
      list: async () => structuredClone(catalog),
      filter: async ({ creation_request_key }) => structuredClone(catalog.filter((row) => row.creation_request_key === creation_request_key)),
      get: async (id) => structuredClone(catalog.find((row) => row.id === id)),
      create: async (data) => {
        const row = { ...data, id: "new-catalog-item" };
        catalog.push(row);
        return structuredClone(row);
      },
    };
    part.builder_data.one_off_part.categoryKey = source;
    const submitted = await run({ ...submission, source_builder_part_id: part.id });
    assert.equal(submitted.duplicate_hints[0].id, "similar");
    const approval = { action: "approve", id: submitted.request.id, proposed: { ...edits, cost_per_unit: 60 } };
    await assert.rejects(run(approval, admin), { status: 400 });
    await assert.rejects(run({ ...approval, ...extra, ...invalid }, admin), { status: 400 });
    assert.equal(rows[0].approval_pending, undefined);
    const { request } = await run({ ...approval, ...extra }, admin);
    assert.equal(request.created_inventory_entity, entityName);
    for (const [field, value] of Object.entries(expected)) assert.deepEqual(catalog[1][field], value);
    assert.equal(part.inventory_entity, entityName);
    assert.equal(part.frozen_unit_cost, 7.5);
  }
});

test("simple services, metal stock and masonry recover lost creates with their native rate fields", async () => {
  for (const [source, entity, input, extra, invalid, existing, expected] of [
    ["labor_services", "LaborServiceInventory",
      { name: "Bench service", product_type: "other", unit_type: "job" }, { minimum_charge: 0 },
      { proposed: { product_type: "permitting" } }, { service_name: "Bench service" },
      { pricing_mode: "per_job", default_rate: 25, minimum_charge: 0 }],
    ["extruded_metals_poles", "Inventory",
      { name: "Steel Angle 2x2", material_type: "Steel", product_type: "Angle", unit_type: "ft" },
      { size: "2x2", standard_length: 20 }, { is_pole: true },
      { material_type: "Steel", product_type: "Angle", size: "2x2" },
      { unit_type: "per_foot", cost_per_unit: 25, standard_length: 20, is_pole: false }],
    ["concrete_stone", "FoundationInventory",
      { name: "Test brick", material_type: "brick_stone", unit_type: "each" },
      { brick_length_inches: 8, brick_width_inches: 4, brick_height_inches: 2 }, { brick_width_inches: 0 },
      { material_name: "Test brick" }, { unit: "each", cost_per_unit: 25, brick_width_inches: 4 }],
  ]) {
    const { run, entities, rows } = fixture();
    const catalog = [{ ...existing, id: "match" }];
    entities[entity] = {
      list: async () => structuredClone(catalog),
      filter: async ({ creation_request_key }) => structuredClone(catalog.filter((item) => item.creation_request_key === creation_request_key)),
      get: async (id) => structuredClone(catalog.find((item) => item.id === id)),
      create: async (data) => {
        catalog.push({ ...data, id: "new-item" });
        throw new Error("Lost response");
      },
    };
    const submitted = await run({
      ...submission, proposed: { ...proposed, ...input, target_source_key: source, cost_per_unit: 25 },
    });
    assert.equal(submitted.duplicate_hints[0].id, "match");
    const approve = { action: "approve", id: submitted.request.id, ...extra };
    await assert.rejects(run({ ...approve, ...invalid }, admin), { status: 400 });
    assert.equal(rows[0].approval_pending, undefined);
    const result = await run(approve, admin);
    assert.equal(result.request.created_inventory_entity, entity);
    assert.equal(result.request.created_inventory_id, "new-item");
    assert.deepEqual(result.duplicate_hints.map(({ id }) => id), ["match"]);
    for (const [field, value] of Object.entries(expected)) assert.equal(catalog[1][field], value);
    assert.equal((await run(approve, admin)).request.created_inventory_id, "new-item");
    assert.equal(catalog.length, 2);
  }
});

test("concurrent approvals have one create winner; ambiguous absence never triggers another create", async () => {
  const { run, hardware, inventory } = fixture();
  const { request } = await run(submission);
  const approve = { action: "approve", id: request.id, proposed: { product_type: "bracket" } };
  let attempts = 0;
  hardware.create = async () => { attempts++; throw new Error("Unknown create outcome"); };
  const results = await Promise.allSettled([run(approve, admin), run(approve, admin)]);
  assert.ok(results.every(({ status }) => status === "rejected"));
  await assert.rejects(run(approve, admin), /needs reconciliation/);
  assert.equal(attempts, 1);
  assert.equal(inventory.length, 1);
});

test("Lighting and Sign Parts & Supplies use separate catalog fields, pricing modes, and duplicate scans", async () => {
  for (const [source, entity, typeField, type, unit, mode] of [
    ["sign_lighting", "SignLightingInventory", "lighting_type", "led_strip", "ft", "per_foot"],
    ["sign_parts_supplies", "SignPartsSuppliesInventory", "category", "adhesive_sealant", "gal", "per_gallon"],
  ]) {
    const { run, entities, part } = fixture();
    const catalog = [{ id: `${source}-match`, item_name: "Frozen bracket" }];
    entities[entity] = {
      list: async () => structuredClone(catalog),
      get: async (id) => structuredClone(catalog.find((item) => item.id === id)),
      filter: async ({ creation_request_key }) => structuredClone(catalog.filter((item) => item.creation_request_key === creation_request_key)),
      create: async (data) => {
        const item = { ...data, id: `${source}-created` };
        catalog.push(item);
        return structuredClone(item);
      },
    };
    part.builder_data.one_off_part.categoryKey = source;
    const submitted = await run({ ...submission, source_builder_part_id: part.id });
    assert.deepEqual(submitted.duplicate_hints.map(({ id }) => id), [`${source}-match`]);
    const approve = { action: "approve", id: submitted.request.id };
    await assert.rejects(run({ ...approve, proposed: { product_type: "bracket" } }, admin), { status: 400 });
    await assert.rejects(run({ ...approve, proposed: { product_type: type, unit_type: "per_pack" }, units_per_box: 10 }, admin), { status: 400 });
    await assert.rejects(run({ ...approve, proposed: { product_type: type, unit_type: "box" } }, admin), { status: 400 });
    assert.equal(catalog.length, 1);
    const approved = await run({ ...approve, proposed: { product_type: type, unit_type: unit } }, admin);
    assert.equal(approved.request.created_inventory_entity, entity);
    assert.equal(catalog[1][typeField], type);
    assert.equal(catalog[1].pricing_mode, mode);
    assert.equal(part.inventory_entity, entity);
    assert.equal(part.unit, "each");
    assert.equal(part.frozen_unit_cost, 7.5);
    assert.deepEqual(approved.duplicate_hints.map(({ id }) => id), [`${source}-match`]);
  }
});

test("Vinyl and Substrates require real geometry and write only their native pricing fields", async () => {
  const scenarios = [
    {
      source: "vinyl", entity: "VinylInventory", nameField: "vinyl_name",
      proposed: { product_type: "cast", unit_type: "lf" },
      geometry: { roll_width_inches: 30, roll_length_yards: 25 },
      invalid: { roll_width_inches: 0 },
      expected: { vinyl_category: "cast", pricing_mode: "per_linear_foot", cost_per_linear_foot: 4 },
    },
    {
      source: "substrates", entity: "DimensionalLetterMaterial", nameField: "material_name",
      proposed: { material_type: "pvc", unit_type: "sheet" },
      geometry: { sheet_width_inches: 48, sheet_length_inches: 96, thickness_inches: 0.25, yield_factor: 0.7, needs_painting: false },
      invalid: { yield_factor: 1.1 },
      expected: { material_type: "pvc", cost_per_sheet: 4, allow_laser: false },
    },
  ];
  for (const { source, entity, nameField, proposed, geometry, invalid, expected } of scenarios) {
    const { run, entities, part, rows } = fixture();
    const catalog = [{ id: "similar", [nameField]: part.part_name }];
    entities[entity] = {
      list: async () => structuredClone(catalog),
      filter: async ({ creation_request_key }) => structuredClone(catalog.filter((item) => item.creation_request_key === creation_request_key)),
      get: async (id) => structuredClone(catalog.find((item) => item.id === id)),
      create: async (data) => {
        const item = { ...data, id: "approved-item" };
        catalog.push(item);
        return structuredClone(item);
      },
    };
    part.builder_data.one_off_part.categoryKey = source;
    const submitted = await run({ ...submission, source_builder_part_id: part.id });
    assert.equal(submitted.duplicate_hints[0].id, "similar");
    const approve = { action: "approve", id: submitted.request.id, proposed: { ...proposed, cost_per_unit: 4 } };
    await assert.rejects(run(approve, admin), { status: 400 });
    await assert.rejects(run({ ...approve, ...geometry, ...invalid }, admin), { status: 400 });
    assert.equal(rows[0].approval_pending, undefined);
    const { request, duplicate_hints } = await run({ ...approve, ...geometry, allow_laser: true }, admin);
    assert.equal(request.created_inventory_entity, entity);
    assert.equal(duplicate_hints[0].id, "similar");
    assert.equal(catalog[1][nameField], part.part_name);
    for (const [field, value] of Object.entries({ ...geometry, ...expected })) assert.equal(catalog[1][field], value);
    assert.equal(catalog[1].cost_per_unit, undefined);
    assert.equal(part.inventory_item_id, "approved-item");
    assert.equal(part.unit, "each");
    assert.equal(part.frozen_unit_cost, 7.5);
  }
});
test("bagged concrete approves per bag without brick dimensions; brick rows are visible to the Foundation builder", async () => {
  const { run, entities, rows } = fixture();
  const catalog = [];
  entities.FoundationInventory = {
    list: async () => structuredClone(catalog),
    filter: async ({ creation_request_key }) => structuredClone(catalog.filter((item) => item.creation_request_key === creation_request_key)),
    get: async (id) => structuredClone(catalog.find((item) => item.id === id)),
    create: async (data) => {
      const row = { ...structuredClone(data), id: "bagged-1" };
      catalog.push(row);
      return structuredClone(row);
    },
  };
  // Review derives the per-piece pricing unit from the requester's "bag" unit.
  const { request } = await run({
    action: "submit", request_id: "bagged-request-01",
    proposed: { name: "Concrete 80lb bag", target_source_key: "concrete_stone", unit_type: "bag", cost_per_unit: 6.25 },
  });
  const review = await run({ action: "review", id: request.id }, admin);
  assert.equal(review.unit_mode, "per_piece", "bag maps to per-piece pricing");
  assert.ok(review.options.concrete_stone.types.includes("bagged_concrete"), "bagged type offered");
  // Brick dimensions stay type-restricted in the review inputs.
  assert.ok(review.options.concrete_stone.inputs.every((input) => Array.isArray(input[4]) && input[4].includes("brick_stone")),
    "brick dimension inputs are restricted to brick_stone");

  const approve = {
    action: "approve", id: request.id,
    proposed: { material_type: "bagged_concrete", unit_type: "per_piece", cost_per_unit: 6.25 },
  };
  const result = await run(approve, admin);
  assert.equal(result.request.created_inventory_entity, "FoundationInventory");
  const created = catalog[0];
  assert.equal(created.material_type, "bagged_concrete");
  assert.equal(created.unit, "bag", "priced per bag");
  assert.equal(created.cost_per_unit, 6.25);
  assert.equal(created.show_in_foundation, true, "visible to the Foundation builder");
  assert.equal(created.brick_length_inches, undefined, "no brick dimensions on a bagged record");
  assert.equal(created.brick_width_inches, undefined);
  assert.equal(created.brick_height_inches, undefined);

  // Unsupported types still fail closed — rebar etc. are out of scope.
  const second = await run({
    action: "submit", request_id: "rebar-request-01",
    proposed: { name: "Rebar", target_source_key: "concrete_stone", unit_type: "each", cost_per_unit: 9 },
  });
  await assert.rejects(run({
    action: "approve", id: second.request.id,
    proposed: { material_type: "rebar", unit_type: "per_piece", cost_per_unit: 9 },
  }, admin), { status: 400 });

  // Brick approvals keep requiring dimensions and now carry the visibility flag.
  const brick = await run({
    action: "submit", request_id: "brick-request-01",
    proposed: { name: "Brick", target_source_key: "concrete_stone", unit_type: "each", cost_per_unit: 2 },
  });
  await assert.rejects(run({
    action: "approve", id: brick.request.id,
    proposed: { material_type: "brick_stone", unit_type: "per_piece", cost_per_unit: 2 },
  }, admin), { status: 400 });
  const brickResult = await run({
    action: "approve", id: brick.request.id,
    proposed: { material_type: "brick_stone", unit_type: "per_piece", cost_per_unit: 2 },
    brick_length_inches: 8, brick_width_inches: 4, brick_height_inches: 2,
  }, admin);
  const brickRow = catalog.find((row) => row.creation_request_key === `inventory-part-request:${brick.request.id}`);
  assert.equal(brickRow.show_in_foundation, true, "brick rows are visible to the Foundation builder");
  assert.equal(brickRow.brick_width_inches, 4);
  assert.equal(brickResult.request.created_inventory_entity, "FoundationInventory");
});

test("concurrent duplicate submissions are healed deterministically instead of corrupting the queue", async () => {
  const { run, rows } = fixture();
  const key = "inventory-request:staff@example.test:synthetic-request-01";
  const seed = (id, created, version) => rows.push({
    id, creation_request_key: key, status: "pending", created_date: created, updated_date: version,
    requested_by_email: "staff@example.test", requested_by_name: "Fixture Staff", requested_at: created,
    proposed: { ...proposed }, price_evidence: [],
  });
  // a race left two identical pending rows: the survivor is the oldest by created_date
  seed("raceB", "2026-12-21T18:10:27.335000", "v1");
  seed("raceA", "2026-12-21T18:10:27.240000", "v1");
  const result = await run({ ...submission });
  assert.equal(result.reused, true);
  assert.equal(result.request.id, "raceA");
  const loser = rows.find((row) => row.id === "raceB");
  assert.equal(loser.status, "withdrawn");
  assert.match(loser.decision_note, /Duplicate of submission raceA/);
  const survivor = rows.find((row) => row.id === "raceA");
  assert.equal(survivor.status, "pending");
  assert.equal(survivor.decision_note, undefined);
});

test("duplicate rows needing manual review still fail closed", async () => {
  const { run, rows } = fixture();
  const key = "inventory-request:staff@example.test:synthetic-request-01";
  rows.push({
    id: "approved1", creation_request_key: key, status: "approved", created_date: "2026-12-21T18:10:27.240000",
    updated_date: "v1", requested_by_email: "staff@example.test", requested_at: "2026-12-21T18:10:27.240000",
    proposed: { ...proposed }, price_evidence: [], created_inventory_id: "inv9",
  });
  rows.push({
    id: "pending1", creation_request_key: key, status: "pending", created_date: "2026-12-21T18:10:27.335000",
    updated_date: "v1", requested_by_email: "staff@example.test", requested_at: "2026-12-21T18:10:27.335000",
    proposed: { ...proposed }, price_evidence: [],
  });
  await assert.rejects(run({ ...submission }), { status: 409, message: "Multiple matching requests need review." });
  // nothing was voided — the approved row is untouchable, so no automatic resolution is safe
  assert.equal(rows.find((row) => row.id === "pending1").status, "pending");
  assert.equal(rows.find((row) => row.id === "approved1").status, "approved");
});

test("a create racing a concurrent twin heals through the recovery path", async () => {
  const { run, rows, requests } = fixture();
  const key = "inventory-request:staff@example.test:synthetic-request-01";
  const original = requests.create;
  // simulate the racer: our create lands, but a twin row appears from a parallel caller
  // before the recovery read — the store has no uniqueness constraint to stop either write.
  requests.create = async (data) => {
    const mine = await original(data);
    rows.push({
      ...structuredClone(data), id: "twin", updated_date: "twin-v",
      created_date: "2020-01-01T00:00:00.000Z",
    });
    return mine;
  };
  const result = await run({ ...submission });
  assert.equal(result.reused, true);
  // the deterministic survivor is the twin (oldest created_date); our own row is voided
  assert.equal(result.request.id, "twin");
  const survivors = rows.filter((row) => row.creation_request_key === key && row.status === "pending");
  assert.equal(survivors.length, 1);
  assert.equal(survivors[0].id, "twin");
  const voided = rows.filter((row) => row.creation_request_key === key && row.status === "withdrawn");
  assert.equal(voided.length, 1);
  assert.match(voided[0].decision_note, /Duplicate of submission twin/);
});

test("rows already voided by a concurrent resolver never block convergence", async () => {
  const { run, rows } = fixture();
  const key = "inventory-request:staff@example.test:synthetic-request-01";
  // live-discovered interference: a parallel resolver already voided one loser — its
  // withdrawn status must not fail resolution for the remaining pending duplicates.
  rows.push({
    id: "voided1", creation_request_key: key, status: "withdrawn",
    decision_note: "Duplicate of submission keep1; voided automatically. The identical request is still pending.",
    created_date: "2026-12-21T18:10:27.240000", updated_date: "v1",
    requested_by_email: "staff@example.test", requested_at: "2026-12-21T18:10:27.240000",
    proposed: { ...proposed }, price_evidence: [],
  });
  rows.push({
    id: "keep1", creation_request_key: key, status: "pending", created_date: "2026-12-21T18:10:27.300000", updated_date: "v1",
    requested_by_email: "staff@example.test", requested_at: "2026-12-21T18:10:27.300000",
    proposed: { ...proposed }, price_evidence: [],
  });
  rows.push({
    id: "extra1", creation_request_key: key, status: "pending", created_date: "2026-12-21T18:10:27.400000", updated_date: "v1",
    requested_by_email: "staff@example.test", requested_at: "2026-12-21T18:10:27.400000",
    proposed: { ...proposed }, price_evidence: [],
  });
  const result = await run({ ...submission });
  assert.equal(result.reused, true);
  assert.equal(result.request.id, "keep1");
  assert.equal(rows.find((row) => row.id === "extra1").status, "withdrawn");
  assert.equal(rows.find((row) => row.id === "keep1").status, "pending");
});
