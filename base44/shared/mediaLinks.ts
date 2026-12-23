// Short-lived links to private files. App-storage files use the platform's
// signed links; Google Drive files stream through the mediaFile function using
// a signed token, so no storage address or credential reaches the browser.
import { constantTimeEqual } from './constantTime.ts';

const LINK_SECONDS = 3600;
const REUSE_MARGIN_MS = 15 * 60_000;

export type MediaLink = { url: string; expires_at: number };

const linkCache = new Map<string, MediaLink>();

export async function signAppFiles(base44: any, keys: string[]): Promise<Map<string, MediaLink>> {
  const links = new Map<string, MediaLink>();
  const pending: string[] = [];
  for (const key of new Set(keys.filter(Boolean))) {
    const cached = linkCache.get(key);
    if (cached && cached.expires_at - Date.now() > REUSE_MARGIN_MS) links.set(key, cached);
    else pending.push(key);
  }
  if (linkCache.size > 5000) linkCache.clear();
  for (let index = 0; index < pending.length; index += 6) {
    const batch = pending.slice(index, index + 6);
    const results = await Promise.allSettled(batch.map((key) =>
      base44.asServiceRole.integrations.Core.CreateFileSignedUrl({ file_uri: key, expires_in: LINK_SECONDS })));
    results.forEach((result, offset) => {
      const url = result.status === 'fulfilled' ? result.value?.signed_url : '';
      if (!url) return;
      const link = { url, expires_at: Date.now() + LINK_SECONDS * 1000 };
      linkCache.set(batch[offset], link);
      links.set(batch[offset], link);
    });
  }
  return links;
}

const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (value: string) => atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='));

// The key is derived for this one purpose, so a file link can never be replayed
// as a staff session and a staff session can never open a file link.
async function signature(body: string) {
  const secret = Deno.env.get('SESSION_SIGNING_SECRET');
  if (!secret) throw Object.assign(new Error('Private links are unavailable right now.'), { status: 503 });
  const utf8 = new TextEncoder();
  const hmac = { name: 'HMAC', hash: 'SHA-256' };
  const root = await crypto.subtle.importKey('raw', utf8.encode(secret), hmac, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', root, utf8.encode('media-file-link:v1'));
  const key = await crypto.subtle.importKey('raw', derived, hmac, false, ['sign']);
  return encode(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(body))));
}

export async function createFileToken(mediaId: string, part: string, companyId: string, expiresAt: number) {
  const body = encode(new TextEncoder().encode(JSON.stringify({ m: mediaId, p: part, c: companyId, e: expiresAt })));
  return `${body}.${await signature(body)}`;
}

export async function readFileToken(token: unknown) {
  const [body, provided] = String(token || '').split('.');
  if (!body || !provided || !constantTimeEqual(await signature(body), provided)) return null;
  try {
    const claims = JSON.parse(decode(body));
    return claims.e > Date.now() ? { mediaId: claims.m, part: claims.p, companyId: claims.c } : null;
  } catch {
    return null;
  }
}

// 'drive_preview' is the picture Google Drive makes of an original, used when a
// photo has no preview of its own. 'report' is a report PDF, which is kept apart
// from the photos and only has the one file.
export const objectFor = (asset: any, part: string) => asset?.objects?.[['drive_preview', 'report'].includes(part) ? 'original' : part];

// Links for one part of several photos: { mediaId: { url, expires_at } }.
export async function linkParts(ctx: { base44: any; appUrl: string }, assets: any[], part: string): Promise<Record<string, MediaLink>> {
  const stored = assets.map((asset) => ({ asset, object: objectFor(asset, part) })).filter(({ object }) => object?.status === 'stored');
  const signed = await signAppFiles(ctx.base44, stored.filter(({ object }) => object.provider === 'app').map(({ object }) => object.key));
  const links: Record<string, MediaLink> = {};
  for (const { asset, object } of stored) {
    if (object.provider === 'app') {
      const link = signed.get(object.key);
      if (link) links[asset.id] = link;
    } else if (object.provider === 'google_drive') {
      // Expiry moves in half-hour steps, so a photo keeps the same address for a
      // while and the browser can reuse the copy it already downloaded.
      const step = 30 * 60_000;
      const expires_at = Math.ceil((Date.now() + LINK_SECONDS * 1000) / step) * step;
      const token = await createFileToken(asset.id, part, asset.company_id, expires_at);
      links[asset.id] = { url: `${ctx.appUrl}/functions/mediaFile?t=${token}`, expires_at };
    }
  }
  return links;
}