import { createLocalStorage } from "./local";
import { createS3Storage } from "./s3";
import type { StorageProvider } from "./types";

let cached: StorageProvider | null = null;

export function resolveStorageDriver(
  configured: string | undefined,
  isVercel: boolean,
): "local" | "s3" {
  const driver = (configured ?? "")
    .trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .toLowerCase();

  if (driver === "s3") return "s3";
  if (isVercel) {
    throw new Error(
      "Vercel requires STORAGE_DRIVER=s3. Set it in the active Vercel environment and redeploy.",
    );
  }
  if (!driver || driver === "local") return "local";

  throw new Error(`STORAGE_DRIVER không hợp lệ: ${driver}. Chỉ nhận "local" hoặc "s3".`);
}

export function getStorage(): StorageProvider {
  if (cached) return cached;

  const driver = resolveStorageDriver(process.env.STORAGE_DRIVER, process.env.VERCEL === "1");
  cached = driver === "s3" ? createS3Storage() : createLocalStorage();
  return cached;
}

export function getMaxUploadBytes(): number {
  const parsed = Number(process.env.UPLOAD_MAX_BYTES ?? 52428800);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 52428800;
}

export * from "./types";
export { getLocalStorageRoot, getPublicPrefix, resolveLocalPath } from "./local";
