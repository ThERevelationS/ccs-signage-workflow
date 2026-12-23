import { resolveFleetStaffUser } from './fleetStaffSession.ts';

// Anyone can open this app and make an account, so being signed in is not
// enough to spend the workspace's credits. Staff invited to the business can,
// and so can an app admin working in the editor.
export async function requireStaff(base44: any, sessionToken: unknown) {
  const staff = await resolveFleetStaffUser(base44, sessionToken);
  if (staff) return staff;
  const user = await base44.auth.me().catch(() => null);
  if (user?.role === 'admin') return user;
  throw Object.assign(new Error('Sign in with your staff account to use this.'), { status: 401 });
}