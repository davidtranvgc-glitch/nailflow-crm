# 💼 Simple CRM — Hệ Thống Cold Call & Quản Lý Khách Hàng Online (7.445+ Data)

Ứng dụng Web CRM Online chuyên dụng cho đội ngũ Telesales / Cold Call chào hàng tới danh sách **7.445 số điện thoại chủ tiệm Nail tại Mỹ** (tích hợp sẵn 100% dữ liệu từ `SDT_My_10_So.xlsx`).

---

## 🌐 3 Cách Sử Dụng Online & Chia Sẻ Đường Link Cho Người Khác Cùng Dùng

### Cách 1 — Lấy Link HTTPS Quốc Tế Ngay Từ Máy Tính Này (10 giây • Miễn phí)
- Nháy đúp file **`Tao-Link-Online-Chia-Se.bat`**
- Hệ thống tự động khởi chạy máy chủ đồng bộ và cấp ngay 1 đường link công khai **`https://xxxx.trycloudflare.com`** (tự động copy vào Clipboard để bạn gửi qua Zalo / Messenger / Telegram).
- Bất kỳ ai mở đường link đó (trên máy tính hoặc điện thoại) đều thấy chung danh sách **7.445 SĐT** và **đồng bộ trực tiếp theo thời gian thực** (ai gọi khách nào, ghi chú gì, thêm email, chuyển trang... tất cả đều cập nhật tức thì!).

### Cách 2 — Đưa Lên Hosting Riêng Chạy Online 24/7 (Hostinger / cPanel)
- Sử dụng file đóng gói sẵn **`NailFlow-CRM-Online-Hosting.zip`** trong thư mục dự án.
- Upload file ZIP vào thư mục `public_html` trên Hostinger và bấm **Extract (Giải nén)**.
- Nhờ tích hợp sẵn **`api.php`**, website chạy Online 24/7 (kể cả khi bạn tắt máy tính) và tự động đồng bộ dữ liệu đa người dùng mà không cần cài đặt MySQL phức tạp!

### Cách 3 — Hosting Tĩnh Miễn Phí 24/7 (Netlify Drop / Vercel) + Phòng Cloud
- Kéo thả thư mục lên **https://app.netlify.com/drop** để nhận link web miễn phí 24/7.
- Bấm nút **🌐 Chia Sẻ Link Online** trên thanh menu → Dán URL **Firebase Realtime Database** (miễn phí của Google) → Hệ thống tự tạo đường link gắn kèm mã phòng (`?cloud=...&room=...`) để gửi cho cả đội Sale cùng dùng chung!

---

## 🔔 Tính Năng Mới Nổi Bật

1. **Thông Báo Đẩy Nhắc Giờ Gọi Lại (Push Notifications + Chuông Báo):**
   - Khi đặt **Lịch hẹn gọi lại** cho khách hàng, hệ thống tự động quét ngầm mỗi 10 giây.
   - Tự động bắn **Thông báo đẩy ra ngoài góc màn hình Windows / Mac** (qua Web Notification & Service Worker `sw.js` kể cả khi đang mở tab khác), đồng thời hiện **Thẻ cảnh báo nổi** kèm tiếng chuông êm tai với các nút **📞 Mở & Gọi ngay** hoặc **💤 Hoãn 10 phút**.
   - Hỗ trợ nhắc sớm trước **5 phút** và nút **🚀 Bắn Thử Thông Báo** ngay trên thanh công cụ.
2. **Quản Lý Email Khách Hàng Toàn Diện:**
   - Thêm trường **✉️ Email khách hàng** trong bảng thông tin & ghi chú cuộc gọi (tự động lưu tức thì + nút **Copy Email** & **Gửi Email `mailto:`** 1 chạm).
   - Hỗ trợ sửa nhanh Email ngay trên bảng chính, tìm kiếm tức thì theo Email, và tự động nhận diện / xuất cột Email khi **Import / Export CSV & Excel (`.xlsx`)**.
3. **Định Danh Người Gọi (`👤 Tên Sale`):**
   - Mỗi người truy cập đường link chia sẻ có thể chọn nhanh nhân viên Sale Take Care (**Leon** hoặc **Sully**) để phân công và theo dõi xuyên suốt trong chuyên mục **🎯 Sale Xem Lại & Follow**.
