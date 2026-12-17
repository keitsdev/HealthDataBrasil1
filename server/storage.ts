// Storage helpers (public/ vs private/ spaces) (V2 dual-space: public/ vs private/)
// Uploads via services gateway presigned URL to S3 (PUT direct).
// - Public assets: use storagePutPublic() -> stored under public/..., rendered via /storage/public/...
// - Private assets: use storagePutPrivate() -> stored under private/... (never exposed via /storage/*);
//   persist only the object key in DB and issue short-lived signed URLs via storageGetSignedUrl(key, 300)
//   after authenticating & authorizing the end-user in your backend.

import { ENV } from "./_core/env.js";

function getServicesConfig() {
  const servicesUrl = ENV.servicesApiUrl;
  const servicesKey = ENV.servicesApiKey;

  if (!servicesUrl || !servicesKey) {
    throw new Error(
      "Storage config missing: set SERVICES_API_URL and SERVICES_API_KEY",
    );
  }

  return { servicesUrl: servicesUrl.replace(/\/+$/, ""), servicesKey };
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

function ensureSpacePrefix(relKey: string, prefix: "public/" | "private/"): string {
  const normalized = normalizeKey(relKey);
  if (normalized.startsWith(prefix)) return normalized;
  if (normalized.startsWith("public/") || normalized.startsWith("private/")) {
    throw new Error(`Storage key "${normalized}" conflicts with target space "${prefix}"`);
  }
  return `${prefix}${normalized}`;
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

/**
 * @deprecated Prefer `storagePutPublic()` for publicly deliverable assets or
 * `storagePutPrivate()` for access-controlled files. Bare keys without a
 * `public/` prefix return `404` on `/storage/*` under `strict_public_only`
 * and remain publicly reachable under `legacy_all`.
 */
export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const { servicesUrl, servicesKey } = getServicesConfig();
  const key = appendHashSuffix(normalizeKey(relKey));

  // 1. Get presigned PUT URL from the services gateway
  const presignUrl = new URL("v1/storage/presign/put", servicesUrl + "/");
  presignUrl.searchParams.set("path", key);

  const presignResp = await fetch(presignUrl, {
    headers: { Authorization: `Bearer ${servicesKey}` },
  });

  if (!presignResp.ok) {
    const msg = await presignResp.text().catch(() => presignResp.statusText);
    throw new Error(`Storage presign failed (${presignResp.status}): ${msg}`);
  }

  const { url: s3Url } = (await presignResp.json()) as { url: string };
  if (!s3Url) throw new Error("Services gateway returned empty presign URL");

  // 2. PUT file directly to S3
  const blob =
    typeof data === "string"
      ? new Blob([data], { type: contentType })
      : new Blob([data as any], { type: contentType });

  const uploadResp = await fetch(s3Url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });

  if (!uploadResp.ok) {
    throw new Error(`Storage upload to S3 failed (${uploadResp.status})`);
  }

  return { key, url: `/storage/${key}` };
}

/**
 * Upload a publicly deliverable asset under `public/`.
 * Returns `{ key, url }` where `url` is `/storage/public/...`.
 */
export async function storagePutPublic(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  return storagePut(ensureSpacePrefix(relKey, "public/"), data, contentType);
}

/**
 * Upload an access-controlled private file under `private/`.
 * Returns `{ key }` only — `/storage/private/*` is permanently blocked (404).
 * Store `key` in your DB and issue short-lived URLs via `storageGetSignedUrl(key, 300)`
 * after authorizing the requesting user in your backend.
 */
export async function storagePutPrivate(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string }> {
  const { key } = await storagePut(ensureSpacePrefix(relKey, "private/"), data, contentType);
  return { key };
}

/**
 * @deprecated Prefer rendering `/storage/public/...` returned by
 * `storagePutPublic()` for public assets, or issuing a short-lived URL via
 * `storageGetSignedUrl(key, 300)` after backend authorization for `private/` files.
 */
export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: `/storage/${key}` };
}

/**
 * Issue a temporary signed CDN download URL via the services gateway.
 * `expiresSeconds` is clamped to the gateway's valid range `[60, 3600]` seconds when provided.
 */
export async function storageGetSignedUrl(
  relKey: string,
  expiresSeconds?: number,
): Promise<string> {
  const { servicesUrl, servicesKey } = getServicesConfig();
  const key = normalizeKey(relKey);

  const getUrl = new URL("v1/storage/presign/get", servicesUrl + "/");
  getUrl.searchParams.set("path", key);
  if (
    typeof expiresSeconds === "number" &&
    Number.isFinite(expiresSeconds) &&
    expiresSeconds > 0
  ) {
    const clamped = Math.min(3600, Math.max(60, Math.floor(expiresSeconds)));
    getUrl.searchParams.set("expires", String(clamped));
  }

  const resp = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${servicesKey}` },
  });

  if (!resp.ok) {
    const msg = await resp.text().catch(() => resp.statusText);
    throw new Error(`Storage signed URL failed (${resp.status}): ${msg}`);
  }

  const { url } = (await resp.json()) as { url: string };
  if (!url) throw new Error("Storage did not return a download URL");
  return url;
}
