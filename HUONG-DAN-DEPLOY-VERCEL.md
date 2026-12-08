# Deploy NhacCuaHoiKS lên Vercel

Hướng dẫn deploy ứng dụng **Next.js 16 + Prisma + Neon PostgreSQL** lên Vercel.

---

## 1. Chuẩn bị

1. Đẩy code hiện tại lên GitHub (`origin main`).
2. Đăng nhập [vercel.com](https://vercel.com) bằng chính tài khoản GitHub đó → **Add New → Project → Import** repo `nhaccuahoiks`.
3. Vercel nhận diện Next.js + file `vercel.json` có sẵn trong repo (không cần chỉnh Build Command thủ công).

### Biến môi trường (Settings → Environment Variables)

Dán đúng các biến dưới đây (Production + Preview):

| Key | Giá trị |
| --- | --- |
| `DATABASE_URL` | chuỗi **-pooler** của Neon (đang có trong `.env`) |
| `DIRECT_URL` | chuỗi Neon **KHÔNG** có `-pooler` (bắt buộc, để tránh lỗi P1002) |
| `AUTH_SECRET` | 1 chuỗi ngẫu nhiên 32+ ký tự |
| `AUTH_URL` | `https://<tên-project>.vercel.app` (đổi lại sau khi gắn domain riêng) |
| `AUTH_TRUST_HOST` | `true` |
| `AUTH_USE_SECURE_COOKIES` | `true` |
| `NEXT_PUBLIC_APP_NAME` | `NhacCuaHoiKS` |
| `STORAGE_DRIVER` | `s3` (xem mục 3) |
| `S3_ENDPOINT` / `S3_REGION` / `S3_BUCKET` / `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` / `S3_PUBLIC_BASE_URL` | điền khi dùng S3 |

> `vercel.json` chạy `prisma generate && prisma migrate deploy && next build`:
> - `prisma generate` là **bắt buộc** vì Prisma Client sinh vào `node_modules/@prisma/client`
>   (không commit lên git) — dùng generator `prisma-client-js`.
> - `prisma migrate deploy` dùng `DIRECT_URL` (nhờ `prisma.config.ts`) nên không bị treo advisory lock.

---

## 2. Deploy

- Bấm **Deploy**. Mỗi lần `git push` lên `main`, Vercel tự build & phát hành lại.
- Sau khi có domain, quay lại đặt `AUTH_URL` = `https://<tên-project>.vercel.app` rồi **Redeploy** (bắt buộc, nếu không sẽ lỗi đăng nhập).
- Kiểm tra: mở `https://<tên-project>.vercel.app/api/health` → phải trả `{"status":"ok", ...}`.

---

## 3. Lưu ý khi chạy trên Vercel

1. **Giới hạn 4.5 MB mỗi request.** API `/api/upload` nhận file qua `request.formData()` nên
   file nhạc lớn (mặc định `UPLOAD_MAX_BYTES=50MB`) sẽ **bị Vercel chặn** trước cả khi app kịp xử lý.
   - Cách A (nhanh, cho demo): đặt `UPLOAD_MAX_BYTES=10485760` (10 MB — script `scripts/vercel-deploy.ps1`
     đã đặt sẵn) để **app** cho phép file tới 10 MB. **Nhưng gói Vercel vẫn chặn request > ~4.5 MB**
     nên file 4.5–10 MB bị Vercel từ chối trước (lỗi 413, khác với lỗi báo của app) — thực tế chỉ
     upload được file ≤ 4.5 MB. Muốn upload file lớn hơn cần triển khai presigned URL.
   - Cách B (đúng chuẩn): upload trực tiếp lên S3/R2 bằng **presigned URL** — cần sửa code ở
     `src/app/api/upload/route.ts` + `src/components/admin/add-music-form.tsx`.
2. **Ổ đĩa chỉ đọc (serverless).** `STORAGE_DRIVER=local` trên Vercel sẽ **không ghi được file**
   (lỗi `EROFS` → API trả "Lỗi hệ thống, vui lòng thử lại sau" ngay khi tải file lên).
   Trên Vercel **bắt buộc** `STORAGE_DRIVER=s3`:
   - **Cloudflare R2 (khuyên dùng — miễn phí 10 GB, không cần thẻ):**
     1. [dash.cloudflare.com](https://dash.cloudflare.com) → **R2 Object Storage** → **Create bucket**
        (ví dụ `nhaccuahoiks`) → vùng để mặc định.
     2. Vào bucket → **Settings** → bật **Public access (r2.dev)** → copy URL dạng
        `https://pub-xxxx.r2.dev` (đây là nơi phát nhạc — không có thì file tải lên không phát được,
        vì `/api/files` sẽ redirect 302 tới URL này).
     3. **Manage R2 API Tokens** → **Create API token** → quyền **Object Read & Write** (scope: bucket vừa tạo)
        → copy **Access Key ID** + **Secret Access Key**.
     4. Điền vào `.env` rồi chạy lại `npm run deploy:vercel` (script tự nạp các biến này lên Vercel):
        ```env
        STORAGE_DRIVER="s3"
        S3_ENDPOINT="https://<ACCOUNT_ID>.r2.cloudflarestorage.com"
        S3_REGION="auto"
        S3_BUCKET="nhaccuahoiks"
        S3_ACCESS_KEY_ID="<tu buoc 3>"
        S3_SECRET_ACCESS_KEY="<tu buoc 3>"
        S3_PUBLIC_BASE_URL="https://pub-xxxx.r2.dev"
        ```
   - Bucket khác: **Backblaze B2** (10 GB), **Supabase Storage** (1 GB), **AWS S3** — cùng cấu hình `S3_*`.
     Driver đã có sẵn ở `src/lib/storage/s3.ts`.
   - Nếu API báo `ENOENT`, runtime nhiều khả năng vẫn đang dùng storage local. Kiểm tra Vercel
     **Project → Settings → Environment Variables**: `STORAGE_DRIVER` phải có giá trị `s3` ở đúng
     environment đang dùng (Production/Preview), rồi redeploy. Vercel sẽ từ chối cấu hình thiếu/sai
     thay vì âm thầm rơi về local. Với lỗi S3 khác, kiểm tra token có quyền `PutObject` lên đúng bucket;
     xem mã lỗi trong giao diện upload hoặc **Vercel → Logs → Functions**. Không chia sẻ access key/secret.
3. **Chọn gói Vercel phù hợp với mục đích sử dụng.** Kiểm tra điều khoản Hobby; nếu dự án dùng cho
   doanh nghiệp hoặc mục đích thương mại, hãy chọn gói Vercel cho phép mục đích đó.
4. **Region.** Mặc định Vercel `iad1` (Mỹ) gần Neon `us-east-2` → truy vấn CSDL nhanh hơn. Đổi sang
   `sin1` (Singapore) thì gần người dùng VN hơn nhưng xa CSDL hơn → cân nhắc.
