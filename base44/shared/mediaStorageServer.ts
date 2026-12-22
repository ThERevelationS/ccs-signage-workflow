// Shop server (NAS) storage through the existing File Bridge. The bridge's own
// gateway does the queueing, permission checks and provenance ledger; the
// on-site agent pulls each file, verifies its SHA-256 and never overwrites.
import { FB_HEALTHY_AGE_MS } from './fileBridgeModel.ts';
import { mediaError } from './mediaModel.ts';

let recentCheck: { online: boolean; at: number } | null = null;

// Cheap yes/no used before each copy, so an offline server never burns retries.
export async function serverOnline(db: any) {
  if (!recentCheck || Date.now() - recentCheck.at > 30_000) recentCheck = { online: (await serverStatus(db)).online, at: Date.now() };
  return recentCheck.online;
}

export async function serverStatus(db: any) {
  const [agents, roots] = await Promise.all([
    db.FileBridgeHealth.list('-last_seen_ms', 20),
    db.FileShareRoot.filter({ enabled: true }, 'root_key', 50),
  ]);
  const lastSeen = Math.max(0, ...agents.map((agent: any) => Number(agent.last_seen_ms) || 0));
  const online = agents.some((agent: any) => agent.role === 'primary' && Date.now() - (agent.last_seen_ms || 0) <= FB_HEALTHY_AGE_MS);
  const byKey = new Map(roots.map((root: any) => [root.root_key, { root_key: root.root_key, name: root.display_name || root.root_key }]));
  return { online, last_seen_ms: lastSeen, roots: [...byKey.values()] };
}

// A customer whose server folder is already confirmed keeps using that folder.
export async function linkedCustomerFolder(db: any, customerId: string, rootKey: string) {
  if (!customerId) return '';
  const links = await db.CustomerFolderLink.filter({ customer_id: customerId, status: 'confirmed', root_key: rootKey }, '-confirmed_at', 1);
  return String(links?.[0]?.folder_path || '');
}

export async function queueServerCopy(base44: any, sessionToken: string, file: {
  rootKey: string; folder: string; name: string; url: string; checksum: string; size: number; customerId: string; requestKey: string;
}) {
  const response = await base44.functions.invoke('fileBridgeAction', {
    session_token: sessionToken,
    action: 'queue_upload',
    root_key: file.rootKey,
    dest_dir: file.folder,
    name: file.name,
    file_url: file.url,
    sha256: file.checksum,
    size: file.size,
    customer_id: file.customerId || undefined,
    request_key: file.requestKey,
  }).catch((error: any) => {
    throw mediaError(String(error?.response?.data?.error || error?.message || 'The shop server could not take the file.'), 502);
  });
  const body = response?.data ?? response;
  if (!body?.command_id) throw mediaError(String(body?.error || 'The shop server could not take the file.'), 502);
  return String(body.command_id);
}

// 'copying' while the agent works, then 'verified' or 'failed'.
export async function serverCopyState(db: any, commandId: string) {
  const command = (await db.FileBridgeCommand.filter({ command_id: commandId }, '-updated_date', 1))?.[0];
  if (!command) return { status: 'failed', error: 'The shop server lost track of this copy.' };
  if (command.status === 'completed') return { status: 'verified', path: String(command.result?.path || command.args?.dest_dir || '') };
  const lapsed = Number(command.expires_at_ms) > 0 && Number(command.expires_at_ms) < Date.now();
  if (['failed', 'expired', 'cancelled'].includes(command.status) || lapsed) {
    return { status: 'failed', error: String(command.error || 'The shop server did not pick up the file in time.') };
  }
  return { status: 'copying' };
}