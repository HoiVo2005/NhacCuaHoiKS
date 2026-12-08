function errorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;

  const value = error as { Code?: unknown; code?: unknown; name?: unknown };
  const code = value.Code ?? value.code ?? value.name;
  return typeof code === "string" ? code.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) : null;
}

export function storageUploadErrorMessage(error: unknown, driver: string): string {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : "";

  if (message.includes("Vercel requires STORAGE_DRIVER=s3")) {
    return "Vercel chưa nhận STORAGE_DRIVER=s3. Đặt biến này trong đúng environment (Production/Preview), kiểm tra không nhập dấu nháy, rồi redeploy.";
  }

  if (message.includes("Thiếu cấu hình S3")) {
    return "Thiếu cấu hình S3: cần S3_BUCKET, S3_ACCESS_KEY_ID và S3_SECRET_ACCESS_KEY trong Environment Variables của Vercel. Sau khi thêm, hãy redeploy.";
  }

  if (code === "AccessDenied" || code === "InvalidAccessKeyId" || code === "SignatureDoesNotMatch") {
    return "S3 từ chối ghi file. Kiểm tra access key/secret và cấp quyền ghi (PutObject) cho bucket trong Vercel Environment Variables.";
  }

  if (code === "NoSuchBucket") {
    return "Không tìm thấy S3 bucket. Kiểm tra S3_BUCKET và bucket đã chọn trong cấu hình Vercel.";
  }

  if (code === "PermanentRedirect" || code === "AuthorizationHeaderMalformed") {
    return "S3 endpoint hoặc region không khớp bucket. Kiểm tra S3_ENDPOINT và S3_REGION trong cấu hình Vercel.";
  }

  if (
    code === "NetworkingError" ||
    code === "TimeoutError" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED"
  ) {
    return "Không kết nối được S3. Kiểm tra S3_ENDPOINT và trạng thái dịch vụ storage.";
  }

  if (code === "ENOENT") {
    return "Không tìm thấy đường dẫn file (ENOENT). Trên Vercel, kiểm tra runtime có STORAGE_DRIVER=s3 trong đúng environment (Production/Preview) và đã redeploy; nếu vẫn lỗi, xem Vercel Function Logs.";
  }

  if (code === "EROFS" || code === "EACCES") {
    return "Storage local không ghi được trên Vercel. Đặt STORAGE_DRIVER=s3 trong Environment Variables rồi redeploy.";
  }

  return code
    ? `Không ghi được file vào storage (mã lỗi: ${code}). Kiểm tra Vercel Function Logs và cấu hình S3_*; không gửi access key/secret.`
    : `Không ghi được file vào storage (${driver}). Kiểm tra Vercel Function Logs và cấu hình S3_*; không gửi access key/secret.`;
}
