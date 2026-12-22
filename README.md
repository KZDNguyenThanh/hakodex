# Hakodex

App Windows tải và đọc offline truyện từ Hako (docln.sbs, ln.hako.vn, docln.net).

## Chạy

Cần Node.js 22 trở lên.

    npm install
    npm run dev

`npm test` chạy test, `npm run dist` đóng gói file cài đặt vào `dist/`.

## Dữ liệu

Mọi thứ nằm trong thư mục `output` cạnh app (khi chạy dev là trong thư mục dự án):

- `library.db`: truyện, ảnh, vị trí đọc
- `epub/`: file EPUB đã xuất
- `app-data/`: cài đặt và cache

## Phím tắt khi đọc

Trái/phải đổi chương, `+`/`-` đổi cỡ chữ, `Esc` về thư viện.

## Lộ trình

- [x] Tải truyện, lưu SQLite, tải tiếp chương còn thiếu
- [x] Trình đọc offline
- [x] Kiểm tra chương mới cho cả thư viện
- [x] Xuất EPUB
- [ ] Đóng gói và tự cập nhật

Chỉ dùng cho mục đích cá nhân. Không chia sẻ lại nội dung của tác giả và nhóm dịch.

Giao diện lấy cảm hứng từ [EndfieldHUD](https://github.com/DDDuoDuo/EndfieldHUD), không dùng code hay hình ảnh của dự án đó.
