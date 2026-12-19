import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { calcWallCaps } = await import(pathToFileURL(path.resolve('.audit-work/wallcap01/cap.bundle.mjs')).href);
const stockCap = { id: 'cap-1', material_type: 'wall_cap', material_name: 'Limestone cap', cap_stock_price: 80, cap_stock_length_inches: 96 };
const goodCap = { component_id: 'c1', cap_inventory_id: 'cap-1', length_inches: 48 };
// T2 probe: one priced + one held (no cost) — what is total?
const t2 = calcWallCaps([goodCap, { ...goodCap, component_id: 'c2', length_inches: 999 }], [stockCap]);
console.log('T2 total:', t2.total, 'caps costs:', t2.caps.map(c => c.cost));
// S2 probe: held row carrying preview cost, no snapshot
const s2 = calcWallCaps([{ ...goodCap, length_inches: 999, cost: 80, cap_name: 'x', stock_length_inches: 96 }], [stockCap]);
console.log('S2 held cost:', s2.caps[0].cost, 'name:', s2.caps[0].cap_name);
// lifecycle probe
const g3a = calcWallCaps([goodCap], [{ ...stockCap, show_in_foundation: false }]);
console.log('inactive codes:', g3a.issues.map(i => i.code));
const g3b = calcWallCaps([goodCap], [{ ...stockCap, deleted: true }]);
console.log('deleted codes:', g3b.issues.map(i => i.code));
