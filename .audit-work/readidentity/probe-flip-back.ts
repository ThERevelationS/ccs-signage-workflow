declare const base44: any;
const rows = await base44.entities.User.filter({ email: 'fred56@gmail.com' });
const fred = (Array.isArray(rows) ? rows : rows?.items ?? [])[0];
await base44.entities.User.update(fred.id, { role: 'staff' });
console.log('flipped to staff at loop ~t+10s');
