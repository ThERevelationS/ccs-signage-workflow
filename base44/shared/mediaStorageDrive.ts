// Google Drive storage through the app's authorized connection. The browser
// uploads straight to Drive with a one-file session, and Drive's own SHA-256
// proves the stored copy matches the file on the phone.
import { mediaError } from './mediaModel.ts';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOADS = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const COPY_CHUNK = 8 * 1024 * 1024;

// Marks a failure as "this storage can't take files right now", so an upload
// waits for it instead of being reported as a broken photo.
const storageProblem = (message: string, status: number) => Object.assign(mediaError(message, status), { code: 'storage' });

async function driveToken(base44: any): Promise<string> {
  const connection = await base44.asServiceRole.connectors.getConnection('googledrive').catch(() => null);
  if (!connection?.accessToken) throw storageProblem('Google Drive is not connected.', 503);
  return connection.accessToken;
}

async function drive(token: string, url: string, init: RequestInit = {}, timeoutMs = 30_000) {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      continue;
    }
    return response;
  }
}

async function driveJson(token: string, url: string, init: RequestInit = {}) {
  const response = await drive(token, url, init);
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;
  const reason = body?.error?.errors?.[0]?.reason || '';
  if (reason === 'storageQuotaExceeded') throw storageProblem('Google Drive is full.', 507);
  throw mediaError(`Google Drive refused the request (${response.status}).`, response.status === 404 ? 404 : 502);
}

const quote = (value: string) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function lookUpFolder(token: string, name: string, parentId: string): Promise<string> {
  const query = `name='${quote(name)}' and '${quote(parentId)}' in parents and mimeType='${FOLDER}' and trashed=false`;
  const found = await driveJson(token, `${FILES}?q=${encodeURIComponent(query)}&orderBy=createdTime&pageSize=1&fields=files(id)`);
  if (found.files?.[0]?.id) return found.files[0].id;
  const made = await driveJson(token, `${FILES}?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parentId] }),
  });
  return made.id;
}

// Holds the lookup itself, not just its answer, so several files heading for
// the same new folder wait for one folder instead of each making their own.
const folderLookups = new Map<string, Promise<string>>();

function findOrCreateFolder(token: string, name: string, parentId: string) {
  const key = `${parentId}/${name}`;
  const known = folderLookups.get(key);
  if (known) return known;
  if (folderLookups.size > 2000) folderLookups.clear();
  const lookup = lookUpFolder(token, name, parentId);
  folderLookups.set(key, lookup);
  lookup.catch(() => folderLookups.delete(key));
  return lookup;
}

// The company's top folder. Recreated if someone removed it in Drive.
export async function ensureDriveRoot(base44: any, saved: { id: string; name: string }, companyName: string) {
  const token = await driveToken(base44);
  if (saved.id) {
    const current = await driveJson(token, `${FILES}/${saved.id}?fields=id,name,trashed`).catch((error) => {
      if (error?.status === 404) return null;
      throw error;
    });
    if (current && !current.trashed) return { id: current.id, name: current.name };
    folderLookups.clear();
  }
  const name = `Signage Photos - ${companyName}`;
  return { id: await findOrCreateFolder(token, name, 'root'), name };
}

async function folderFor(token: string, rootId: string, folder: string) {
  let parent = rootId;
  for (const segment of folder.split('/').filter(Boolean)) parent = await findOrCreateFolder(token, segment, parent);
  return parent;
}

type DriveFile = { rootId: string; folder: string; name: string; mime: string; size: number; mediaId?: string; part?: string };

// Opens an upload session for exactly one file. The file id is chosen up front,
// so repeating an interrupted upload cannot leave two copies behind. The photo
// and part are written onto the Drive file, which is how a finished upload
// proves which photo it belongs to.
export async function openDriveUpload(base44: any, file: DriveFile, options: { fileId?: string; origin?: string } = {}) {
  const token = await driveToken(base44);
  const fileId = options.fileId || (await driveJson(token, `${FILES}/generateIds?count=1&space=drive`)).ids?.[0];
  const parent = await folderFor(token, file.rootId, file.folder);
  const response = await drive(token, `${UPLOADS}?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Upload-Content-Type': file.mime,
      ...(file.size ? { 'X-Upload-Content-Length': String(file.size) } : {}),
      ...(options.origin ? { Origin: options.origin } : {}),
    },
    body: JSON.stringify({
      id: fileId, name: file.name, parents: [parent],
      ...(file.mediaId ? { appProperties: { media_id: file.mediaId, part: file.part } } : {}),
    }),
  });
  const uploadUrl = response.headers.get('location') || '';
  if (response.status === 404) {
    folderLookups.clear();
    throw mediaError('The Google Drive photo folder is missing. Run the Google Drive test in photo storage settings to rebuild it.', 409);
  }
  if (!response.ok || !uploadUrl) {
    const reason = (await response.json().catch(() => null))?.error?.errors?.[0]?.reason;
    if (reason === 'storageQuotaExceeded') throw storageProblem('Google Drive is full.', 507);
    throw mediaError(`Google Drive could not start the upload (${response.status}).`, 502);
  }
  return { fileId, uploadUrl };
}

export async function readDriveFile(base44: any, fileId: string) {
  const token = await driveToken(base44);
  const file = await driveJson(token, `${FILES}/${encodeURIComponent(fileId)}?fields=id,size,sha256Checksum,trashed,appProperties`).catch((error) => {
    if (error?.status === 404) return null;
    throw error;
  });
  if (!file || file.trashed) return null;
  return {
    id: file.id, size: Number(file.size) || 0, checksum: file.sha256Checksum || '',
    mediaId: file.appProperties?.media_id || '', part: file.appProperties?.part || '',
  };
}

export async function streamDriveFile(base44: any, fileId: string, range: string | null) {
  const token = await driveToken(base44);
  return await drive(token, `${FILES}/${encodeURIComponent(fileId)}?alt=media`, range ? { headers: { Range: range } } : {}, 280_000);
}

export async function readDriveBytes(base44: any, fileId: string, range: string | null = null) {
  const response = await streamDriveFile(base44, fileId, range);
  return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
}

// Google Drive makes a JPEG of the photos and videos it keeps, including phone
// formats most browsers can't open. Its link only works for this connection, so
// the picture is fetched here and passed on. Null while Drive has none yet.
export async function streamDrivePreview(base44: any, fileId: string, size: number) {
  const token = await driveToken(base44);
  const file = await driveJson(token, `${FILES}/${encodeURIComponent(fileId)}?fields=thumbnailLink`);
  return file.thumbnailLink ? await drive(token, file.thumbnailLink.replace(/=s\d+$/, `=s${size}`)) : null;
}

export async function deleteDriveFile(base44: any, fileId: string) {
  const response = await drive(await driveToken(base44), `${FILES}/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
  return response.ok || response.status === 404;
}

// Copies a file into Drive a few megabytes at a time so large videos never have
// to fit in memory.
export async function copyIntoDrive(base44: any, sourceUrl: string, file: DriveFile, fileId?: string) {
  const session = await openDriveUpload(base44, file, { fileId });
  for (let start = 0; start < file.size; start += COPY_CHUNK) {
    const end = Math.min(start + COPY_CHUNK, file.size) - 1;
    const source = await fetch(sourceUrl, { headers: { Range: `bytes=${start}-${end}` }, signal: AbortSignal.timeout(60_000) });
    if (!source.ok) throw mediaError(`The original could not be read (${source.status}).`, 502);
    let bytes = new Uint8Array(await source.arrayBuffer());
    // A source that ignores ranges returns the whole file; keep only this slice.
    if (source.status === 200 && bytes.length > end - start + 1) bytes = bytes.slice(start, end + 1);
    const response = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Range': `bytes ${start}-${end}/${file.size}` },
      body: bytes,
      signal: AbortSignal.timeout(120_000),
    });
    if (![200, 201, 308].includes(response.status)) throw mediaError(`Google Drive stopped the copy (${response.status}).`, 502);
  }
  return session.fileId;
}

export async function driveAccount(base44: any) {
  const about = await driveJson(await driveToken(base44), 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress),storageQuota(limit,usage)');
  const quota = about.storageQuota || {};
  return { account: String(about.user?.emailAddress || ''), used_bytes: Number(quota.usage) || 0, limit_bytes: Number(quota.limit) || 0 };
}

export async function testDrive(base44: any, saved: { id: string; name: string }, companyName: string) {
  const root = await ensureDriveRoot(base44, saved, companyName);
  const bytes = new TextEncoder().encode('Signage photo storage test');
  const session = await openDriveUpload(base44, { rootId: root.id, folder: '', name: 'Connection test.txt', mime: 'text/plain', size: bytes.length });
  const written = await fetch(session.uploadUrl, { method: 'PUT', body: bytes, signal: AbortSignal.timeout(30_000) });
  const stored = written.ok ? await readDriveFile(base44, session.fileId) : null;
  const removed = stored ? await deleteDriveFile(base44, session.fileId) : false;
  if (stored?.size !== bytes.length || !removed) throw mediaError('Google Drive did not keep the test file.', 502);
  return { root, ...await driveAccount(base44) };
}