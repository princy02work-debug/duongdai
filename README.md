# Thư Viện Giáo Trình Đương Đại (當代中文課程) — Bản dùng với Cloudflare R2

## 1. Quét tạo 3 file JSON từ thư mục `public/` trên máy (chỉ chạy khi thêm/sửa sách)
Chép toàn bộ sách (`.pdf`, `.html`) và audio (`.mp3`) vào 3 thư mục trong `public/`:
- `public/sach-giao-khoa/`
- `public/sach-bai-tap/`
- `public/audio/`

Sau đó mở PowerShell ngay trong thư mục dự án và chạy:
```powershell
npm install
npm run scan
```
Lệnh này tự cập nhật 3 tệp `src/data/sach-giao-khoa.json`, `src/data/sach-bai-tap.json` và `src/data/audio.json`.

## 2. Đẩy 3 thư mục `public/` lên Cloudflare R2 bằng Rclone
Thay `DAN_ACCESS_KEY_ID`, `DAN_SECRET_ACCESS_KEY`, `DAN_ACCOUNT_ID` và `TEN_BUCKET` bằng thông tin lấy từ Cloudflare R2 (mục **Manage R2 API Tokens**):

```powershell
rclone config create r2 s3 provider Cloudflare access_key_id "DAN_ACCESS_KEY_ID" secret_access_key "DAN_SECRET_ACCESS_KEY" region auto endpoint "https://DAN_ACCOUNT_ID.r2.cloudflarestorage.com"

rclone copy .\public\sach-giao-khoa r2:TEN_BUCKET/sach-giao-khoa --progress --transfers 8
rclone copy .\public\sach-bai-tap r2:TEN_BUCKET/sach-bai-tap --progress --transfers 8
rclone copy .\public\audio r2:TEN_BUCKET/audio --progress --transfers 8
```

## 3. Bật Public URL & CORS trên Cloudflare R2
Trong bucket trên Cloudflare R2 → tab **Settings**:
- **Public Development URL** (r2.dev): bấm **Enable** để lấy link dạng `https://pub-xxxxxxxx.r2.dev`.
- **CORS Policy**: bấm **Edit CORS policy** và dán đoạn JSON sau:
```json
[
  {
    "AllowedOrigins": ["*"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 86400
  }
]
```

## 4. Tạo file `.env` trỏ sang Cloudflare R2 & chạy thử
Tạo file `.env` (hoặc đổi tên `.env.example` thành `.env`) với nội dung:
```env
VITE_MEDIA_BASE_URL=https://pub-xxxxxxxx.r2.dev
```
Sau đó chạy thử trên máy:
```powershell
npm run dev
```

## 5. Đưa web lên mạng (GitHub + Vercel)
File `.gitignore` đã loại sẵn `public/sach-giao-khoa/`, `public/sach-bai-tap/`, `public/audio/` và `.env` nên kho Git chỉ nặng vài chục KB.
Khi deploy lên **Vercel**, vào **Settings → Environment Variables** thêm:
- Key: `VITE_MEDIA_BASE_URL`
- Value: `https://pub-xxxxxxxx.r2.dev` (không có dấu `/` ở cuối)
