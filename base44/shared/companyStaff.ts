// Who works at a company, and finding the person a job means.
import { cleanEmail } from './companyScope.ts';
import { list, readAll } from './readAll.ts';

export type Person = { name: string; email: string; skills: string[] };

// Staff from before companies existed have no membership. They belong to the
// install's original company.
export async function companyStaff(db: any, companyId: string, defaultCompanyId: string): Promise<Person[]> {
  const [staff, members] = await Promise.all([
    readAll(db.AuthorizedEmail, { is_deactivated: { $ne: true } }, ['id', 'email', 'full_name', 'sales_roles', 'access_expires_on']),
    readAll(db.CompanyMembership, {}, ['email', 'company_id']),
  ]);
  const homes = new Map(members.map((member) => [cleanEmail(member.email), member.company_id]));
  const today = new Date().toISOString().slice(0, 10);
  return staff
    .filter((row) => (homes.get(cleanEmail(row.email)) || defaultCompanyId) === companyId && !(row.access_expires_on && String(row.access_expires_on).slice(0, 10) < today))
    .map((row) => ({ name: String(row.full_name || row.email).trim(), email: cleanEmail(row.email), skills: list(row.sales_roles) }));
}

// Jobs name people by email, by full name, or often just by first name. A first
// name only counts when one person has it.
export function findPerson(staff: Person[], value: unknown): Person | null {
  const wanted = String(value || '').trim().toLowerCase();
  if (!wanted) return null;
  const exact = staff.find((person) => person.email === wanted || person.name.toLowerCase() === wanted);
  if (exact) return exact;
  const alike = staff.filter((person) => person.name.toLowerCase().split(' ')[0] === wanted);
  return alike.length === 1 ? alike[0] : null;
}