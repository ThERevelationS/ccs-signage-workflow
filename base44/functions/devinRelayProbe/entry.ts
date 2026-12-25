import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

export default async function(req: Request): Promise<Response> {
  const base44 = createClientFromRequest(req);
  const user = await base44.auth.me().catch(() => null);
  if (user?.role !== 'admin') return Response.json({ error: 'Admin access required.' }, { status: 401 });
  const targets = [
    ['relayRoot', 'https://brett.tail617c5d.ts.net/'],
    ['relayAsk', 'https://brett.tail617c5d.ts.net/v1/ask'],
    ['example', 'https://example.com/'],
  ] as const;
  const results: Record<string, unknown> = {};
  for (const [name, url] of targets) {
    const started = Date.now();
    try {
      const response = await fetch(url, {
        method: name === 'relayAsk' ? 'POST' : 'GET',
        headers: name === 'relayAsk' ? { 'content-type': 'application/json' } : undefined,
        body: name === 'relayAsk' ? JSON.stringify({ feature: 'analyzeDocument', prompt: 'connectivity probe' }) : undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
      results[name] = { ok: true, status: response.status, ms: Date.now() - started };
    } catch (error: any) {
      results[name] = {
        ok: false,
        ms: Date.now() - started,
        name: error?.name,
        message: String(error?.message || error),
        cause: error?.cause ? { name: error.cause?.name, message: String(error.cause?.message || error.cause), code: error.cause?.code } : undefined,
      };
    }
  }
  return Response.json({ results });
}
