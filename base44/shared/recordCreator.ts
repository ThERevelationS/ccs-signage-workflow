// Who created a record. Staff save through backend functions, so the platform
// only sees the app itself as the creator; the person's name and staff id are
// stored alongside. Their email address is looked up here when a message has to
// reach them. It is never stored on the record or sent to a browser.
const clean = (value: unknown) => String(value ?? '').trim();
const missing = (error: any) => (Number(error?.status) === 404 ? null : Promise.reject(error));

export const creatorStamp = (user: any) => ({
  created_by_name: clean(user?.full_name),
  created_by_staff_id: user?.role === 'kiosk' ? '' : clean(user?.id),
});

async function creatorOf(base44: any, record: any) {
  const { AuthorizedEmail, User } = base44.asServiceRole.entities;
  if (clean(record?.created_by_staff_id)) return AuthorizedEmail.get(clean(record.created_by_staff_id)).catch(missing);
  if (clean(record?.created_by_id)) return User.get(clean(record.created_by_id)).catch(missing);
  return null;
}

export const creatorEmail = async (base44: any, record: any) => clean((await creatorOf(base44, record))?.email);

export const creatorName = async (base44: any, record: any) =>
  clean(record?.created_by_name) || clean((await creatorOf(base44, record))?.full_name);

// Two people can share a name; then nobody is guessed.
export async function staffEmailByName(base44: any, name: unknown) {
  if (!clean(name)) return '';
  const rows = await base44.asServiceRole.entities.AuthorizedEmail.filter({ full_name: clean(name) });
  return rows?.length === 1 ? clean(rows[0].email) : '';
}