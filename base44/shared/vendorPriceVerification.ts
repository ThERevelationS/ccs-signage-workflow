import { PRICE_EVIDENCE_MATCH_VERSION, verifyPriceEvidenceContent } from "./priceEvidenceMatch.mjs";

const FETCH_TIMEOUT_MS = 6000;
const RESPONSE_SIZE_CAP_BYTES = 1024 * 1024;
const REDIRECT_CAP = 5;
const PRICE_VERIFICATION_USER_AGENT = "CCS-Signage-Estimator/1.0 price-verification";

export function configuredVendorOrigins() {
  return (Deno.env.get("ESTIMATOR_VENDOR_ORIGINS") || "").split(",").map((origin) => origin.trim()).filter(Boolean);
}

const verificationError = (message: string, httpStatus: number | null = null) =>
  Object.assign(new Error(message), { httpStatus });

// ---------------------------------------------------------------------------
// Safe external fetching (adapted from the permitting fleet helper, tightened
// for this verifier's 6s/1MB contract)
// ---------------------------------------------------------------------------
const BLOCKED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isBlockedIpv4(ip: string) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51) return true;
  if (a === 203 && b === 0) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedIpv6(ip: string) {
  const value = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (value === "::" || value === "::1" || value.startsWith("::")) return true;
  if (value.startsWith("fc") || value.startsWith("fd")) return true;
  if (value.startsWith("fe")) return true;
  if (value.startsWith("ff")) return true;
  if (value.startsWith("2001:db8:") || value === "2001:db8::") return true;
  if (value.startsWith("2002:")) return true;
  if (value.startsWith("2001:0:") || value === "2001::") return true;
  if (value.startsWith("64:ff9b:")) return true;
  const hexTail = /(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(value);
  if (hexTail) {
    const hi = parseInt(hexTail[1], 16);
    const lo = parseInt(hexTail[2], 16);
    if (isBlockedIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`)) return true;
  }
  if (value.startsWith("2001:0000:")) return true;
  const mapped = /(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  return mapped ? isBlockedIpv4(mapped[1]) : false;
}

const looksLikeIpv4 = (hostname: string) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname);
const isBlockedAddress = (address: string) => (address.includes(":") ? isBlockedIpv6(address) : isBlockedIpv4(address));

async function resolveDnsWithinDeadline(hostname: string, recordType: "A" | "AAAA", signal: AbortSignal) {
  signal.throwIfAborted();
  let onAbort: () => void;
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([Deno.resolveDns(hostname, recordType), aborted]);
  } finally {
    signal.removeEventListener("abort", onAbort!);
  }
}

async function assertSafeExternalUrl(input: unknown, signal: AbortSignal): Promise<URL> {
  let url: URL;
  try {
    url = new URL(String(input || "").trim());
  } catch {
    throw verificationError("invalid_url");
  }
  if (url.protocol !== "https:") throw verificationError("only_https_urls_are_allowed");
  if (url.port && !((url.protocol === "http:" && url.port === "80") || (url.protocol === "https:" && url.port === "443"))) {
    throw verificationError("only_standard_web_ports_are_allowed");
  }
  if (url.username || url.password) throw verificationError("url_credentials_are_not_allowed");

  // Only operator-reviewed public origins are trusted. DNS preflight alone
  // cannot bind the address used by fetch.
  const trustedOrigins = configuredVendorOrigins();
  if (!trustedOrigins.includes(url.origin)) throw verificationError("vendor_origin_not_configured");
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname || hostname === "localhost" || BLOCKED_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw verificationError("private_or_local_network_destination");
  }
  if (looksLikeIpv4(hostname) && isBlockedIpv4(hostname)) throw verificationError("private_or_reserved_network_destination");
  if (hostname.includes(":") && isBlockedIpv6(hostname)) throw verificationError("private_or_reserved_network_destination");

  if (!looksLikeIpv4(hostname) && !hostname.includes(":")) {
    let resolved = 0;
    for (const recordType of ["A", "AAAA"] as const) {
      try {
        const answers = await resolveDnsWithinDeadline(hostname, recordType, signal);
        for (const address of answers) {
          resolved += 1;
          if (isBlockedAddress(String(address))) throw verificationError("private_or_reserved_network_destination");
        }
      } catch (error: any) {
        signal.throwIfAborted();
        if (error?.httpStatus !== undefined || /private_or_reserved/.test(String(error?.message || ""))) throw error;
        if (error?.name !== "NotFound") throw verificationError("dns_lookup_failed");
      }
    }
    if (resolved === 0) throw verificationError("hostname_could_not_be_resolved_safely");
  }
  return url;
}

async function safeExternalFetch(input: unknown, init: RequestInit = {}, maxRedirects = REDIRECT_CAP) {
  const signal = init.signal ?? AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = await assertSafeExternalUrl(input, signal);
  let requestInit: RequestInit = { ...init, redirect: "manual", signal };
  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
    const response = await fetch(url, requestInit);
    if (!REDIRECT_STATUSES.has(response.status)) return response;
    const location = response.headers.get("location");
    response.body?.cancel().catch(() => {});
    if (redirectCount === maxRedirects) throw verificationError("too_many_redirects", response.status);
    if (!location) throw verificationError("redirect_missing_location", response.status);
    const nextUrl = await assertSafeExternalUrl(new URL(location, url).toString(), signal);
    if (nextUrl.host !== url.host && requestInit.headers) {
      const headers = new Headers(requestInit.headers);
      headers.delete("authorization");
      headers.delete("Authorization");
      requestInit = { ...requestInit, headers };
    }
    url = nextUrl;
  }
  throw verificationError("external_document_could_not_be_fetched_safely");
}

async function readResponseTextCapped(response: Response, capBytes: number) {
  if (!response.body) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > capBytes) throw verificationError("response_too_large", response.status);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const bytes = value?.byteLength || 0;
      if (total + bytes > capBytes) {
        await reader.cancel().catch(() => {});
        throw verificationError("response_too_large", response.status);
      }
      total += bytes;
      if (bytes) text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

export function shortDetail(value: unknown, fallback = "verification_failed") {
  const text = String(value ?? "").trim().slice(0, 180).replace(/\s+/g, " ");
  return (text || fallback).slice(0, 180);
}

async function fetchVendorPage(url: string) {
  let httpStatus: number | null = null;
  try {
    const response = await safeExternalFetch(url, {
      headers: {
        "User-Agent": PRICE_VERIFICATION_USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9",
        "Accept-Language": "en-US,en;q=0.8",
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }, REDIRECT_CAP);
    httpStatus = response.status;
    if (!response.ok) {
      response.body?.cancel().catch(() => {});
      return { outcome: "unreachable", httpStatus, detail: `http_${response.status}` };
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!/^(text\/html|application\/xhtml\+xml)(?:\s*;|\s*$)/.test(contentType)) {
      response.body?.cancel().catch(() => {});
      return { outcome: "unreachable", httpStatus, detail: `non_html_content_type:${contentType.split(";")[0] || "missing"}` };
    }
    try {
      const html = await readResponseTextCapped(response, RESPONSE_SIZE_CAP_BYTES);
      return { outcome: "fetched", httpStatus, html };
    } catch (error: any) {
      return { outcome: "unreachable", httpStatus: error?.httpStatus ?? httpStatus, detail: shortDetail(error?.message || error) };
    }
  } catch (error: any) {
    return { outcome: "unreachable", httpStatus: error?.httpStatus ?? httpStatus, detail: shortDetail(error?.message || error) };
  }
}

export async function verifyVendorPrice(url: string, quotedText: string, unitCostCents: number) {
  const fetched = await fetchVendorPage(url);
  if (fetched.outcome !== "fetched") {
    return { status: "unreachable", detail: fetched.detail || "fetch_failed", httpStatus: fetched.httpStatus ?? null };
  }
  const assessment = verifyPriceEvidenceContent(fetched.html, {
    quotedText: quotedText,
    unitCostCents: unitCostCents,
  });
  return {
    status: assessment.verification_status,
    detail: assessment.matched
      ? `quote_and_unit_cost_matched:${PRICE_EVIDENCE_MATCH_VERSION}`
      : assessment.mismatch_reasons.join("+"),
    httpStatus: fetched.httpStatus ?? null,
  };
}
