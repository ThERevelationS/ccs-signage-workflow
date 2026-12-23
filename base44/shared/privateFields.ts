// Fields only an admin or the person who created the record may see. The entity
// rules cover direct reads. Staff read through backend functions, which skip
// those rules, so every function that hands one of these records to a browser
// passes it through visibleRecord first.
export const PRIVATE_FIELDS: Record<string, string[]> = {
  WorkOrder: [
    'address_line_2', 'billing_address', 'billing_address_line_2', 'billing_schedule',
    'contact_email', 'contact_phone', 'health_notes', 'health_override',
  ],
  SalesFilter: ['owner_email'],
  QuickProductCategory: ['owner_email'],
  SourceCollectionQueue: ['research_dispatch_token'],
};

const same = (a: unknown, b: unknown) => {
  const left = String(a ?? '').trim().toLowerCase();
  return left !== '' && left === String(b ?? '').trim().toLowerCase();
};
const isPrivate = (entity: string, field: string) => (PRIVATE_FIELDS[entity] || []).includes(field);
const refused = (message: string) => Object.assign(new Error(message), { status: 403 });

const canSeePrivateFields = (row: any, user: any) => user?.role === 'admin'
  || same(row?.created_by_staff_id, user?.id) || same(row?.owner_email, user?.email);

// created_by is the creator's email address, so it never goes to a browser.
export function visibleRecord(entity: string, row: any, user: any) {
  if (!row || typeof row !== 'object') return row;
  const { created_by: _creatorEmail, ...visible } = row;
  if (!canSeePrivateFields(row, user)) for (const field of PRIVATE_FIELDS[entity] || []) delete visible[field];
  return visible;
}

export function assertCanSee(entity: string, row: any, fields: string[], user: any) {
  if (!canSeePrivateFields(row, user) && fields.some((field) => isPrivate(entity, field))) {
    throw refused('Only an admin or the person who added this can see or change that.');
  }
}

// A form shows these fields blank to someone who can't see them, and saving it
// would wipe the real values. Leave them as they are instead.
export function keepPrivateFields(entity: string, current: any, patch: any, user: any) {
  const fields = Object.keys(patch);
  if (fields.length && fields.every((field) => isPrivate(entity, field))) return assertCanSee(entity, current, fields, user);
  if (canSeePrivateFields(current, user)) return;
  for (const field of fields) if (isPrivate(entity, field)) delete patch[field];
}

// Searching or sorting by a hidden field would give its value away.
export function assertSearchable(entity: string, fields: string[], user: any) {
  if (user?.role !== 'admin' && fields.some((field) => isPrivate(entity, field.trim().replace(/^-/, '').split('.')[0]))) {
    throw refused('Only an admin can search by that.');
  }
}