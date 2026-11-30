# Hướng dẫn dùng Cline để tiếp tục code

## Môi trường

- Mở thư mục gốc `Nhac_cua_hoi` trong VS Code.
- Yêu cầu Node.js 20 trở lên.
- Cài dependencies bằng `npm install`.
- Tạo và điền cấu hình môi trường bằng `npm run env:write`.
- Dùng lệnh `npm run dev` để chạy ứng dụng tại `http://localhost:3000`.

## Quy tắc khi yêu cầu Cline

1. Mô tả hành vi mong muốn, không chỉ nêu lỗi.
2. Chỉ định file hoặc thư mục cần thay đổi khi có thể.
3. Yêu cầu Cline đọc code liên quan trước khi chỉnh.
4. Không yêu cầu thay đổi cấu hình bí mật hoặc commit file `.env`.
5. Yêu cầu Cline chạy kiểm tra nhỏ nhất liên quan sau mỗi thay đổi.
6. Kiểm tra `git diff` và không cho Cline ghi đè thay đổi chưa commit nếu chưa xác nhận.

## Câu lệnh kiểm tra

```powershell
npm run typecheck
npm run lint
npm run build
```

## Cấu trúc quan trọng

- Giao diện người dùng: `src/app/`
- Thành phần React: `src/components/`
- API: `src/app/api/`
- Database và Prisma: `prisma/`
- Script kiểm tra: `scripts/`
- Cấu hình chung: `src/lib/`, `src/types/`
- Remix Studio: `src/components/admin/remix-studio.tsx`

## Kiểm tra database

```powershell
npm run db:generate
npm run db:check
```

## Yêu cầu mẫu

- `Thêm nút ... vào trang ...; giữ nguyên kiểu hiện tại và thêm kiểm tra responsive. Chỉ sửa các file liên quan.`
- `Sửa lỗi type ở src/components/... rồi chạy npm run typecheck.`
- `Kiểm tra Remix Studio trên mobile và sửa các lỗi làm lệch bố cục.`
- `Viết test cho ...; dùng cấu trúc test hiện có và chỉ chạy test liên quan.`

## Khi gặp lỗi

- Dán nguyên thông báo lỗi hoặc tên file từ Problems panel.
- Yêu cầu Cline giải thích nguyên nhân trước, sau đó đưa ra bản sửa tối thiểu.
- Không xóa thư mục `node_modules`, `.next`, `.open-next`, `.wrangler` bằng các lệnh xoá toàn thư mục trừ khi cần dọn cache; chạy `npm install` lại sau đó.
