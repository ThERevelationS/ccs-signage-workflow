import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { objectFor, readFileToken } from '../../shared/mediaLinks.ts';
import { streamDriveFile, streamDrivePreview } from '../../shared/mediaStorageDrive.ts';

// Streams one private Google Drive file. The signed, one-hour token is the
// permission: it names a single stored file and is only issued by mediaAction
// after the staff session and company have been checked.
const refuse = (message: string, status: number) =>
  new Response(message, { status, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });

export default async function(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'range' } });
  }
  try {
    const claims = await readFileToken(new URL(req.url).searchParams.get('t'));
    if (!claims) return refuse('This link has expired.', 403);
    const base44 = createClientFromRequest(req);
    const kept = base44.asServiceRole.entities[claims.part === 'report' ? 'PhotoReportFile' : 'MediaAsset'];
    const asset = await kept.get(claims.mediaId).catch((error: any) => {
      if (error?.status === 404) return null;
      throw error;
    });
    const object = objectFor(asset, claims.part);
    if (!asset || asset.company_id !== claims.companyId || object?.provider !== 'google_drive' || object.status !== 'stored') {
      return refuse('This file is not available.', 404);
    }
    const drivePicture = claims.part === 'drive_preview';
    const source = drivePicture
      ? await streamDrivePreview(base44, object.key, 2048)
      : await streamDriveFile(base44, object.key, req.headers.get('range'));
    if (!source) return refuse('A preview of this file is not ready yet.', 404);
    if (!source.ok) return refuse('Google Drive could not open this file.', source.status === 404 ? 404 : 502);
    const headers = new Headers({
      'Content-Type': drivePicture ? 'image/jpeg' : object.mime || asset.mime_type || 'application/octet-stream',
      'Cache-Control': 'private, max-age=3000',
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    });
    for (const name of ['content-length', 'content-range']) {
      const value = source.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(source.body, { status: source.status, headers });
  } catch (error: any) {
    console.error('mediaFile failed:', error?.message);
    return refuse('This file could not be opened.', Number(error?.status) === 503 ? 503 : 500);
  }
}