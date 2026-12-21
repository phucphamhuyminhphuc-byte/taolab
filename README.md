# TáoLab

[Trạm đo](https://phucphamhuyminhphuc-byte.github.io/taolab/) · [Tự đo táo](https://phucphamhuyminhphuc-byte.github.io/taolab/doi-chieu.html) · [Bài báo và giới hạn](https://phucphamhuyminhphuc-byte.github.io/taolab/nghien-cuu.html)

Web tĩnh bằng tiếng Việt cho ESP32 chạy giao thức TáoLab. Dùng Chrome hoặc Edge qua HTTPS hay localhost. Web Bluetooth nhận luồng đo trực tiếp. Web Serial là lựa chọn khác trên máy tính. Có thể chạy trên máy riêng bằng lệnh python -m http.server 8765 --bind 127.0.0.1 trong thư mục này.

- Với firmware 1.3, chọn **Đa tần** để ghi 125, 250, 500, 750, 1.000 và 2.000 Hz. 1 kHz được lặp lại để kiểm tra thay đổi trong lúc cắm. Chỉ có 1 kHz dùng hệ số hiệu chỉnh đã lưu.
- Chọn **Lô táo** để quản lý 8 hoặc 12 quả. Mỗi quả có 3 vị trí. Ghi 15 giây tại mỗi vị trí rồi xem so sánh theo giống. Máy hiện sóng ngoài là tùy chọn.
- Nhật ký, dữ liệu ghép và tệp người dùng được lưu tại trình duyệt theo nguồn gốc trang web. Dùng bản cục bộ riêng cho thông tin nhạy cảm. Giữ bản gốc, tải CSV trước khi xóa dữ liệu trang. Không đưa số liệu cá nhân vào kho này.
- Hai que đo điện ở 1 kHz không xác định thuốc trừ sâu hoặc an toàn thực phẩm. Không pha hoặc bơm thuốc vào quả. Mục phiếu là phần nhập kết quả độc lập của đúng mẫu nếu có.
- Bảng Roy là mô hình tính lại từ [bài báo](https://doi.org/10.3934/biophy.2020004). Bảng Kluza là số liệu đo bằng điện cực ngoài vỏ theo [Foods 2025](https://doi.org/10.3390/foods14060947). Không dùng hai bảng này làm ngưỡng nhận diện hóa chất.

Phông chữ Manrope kèm giấy phép trong LICENSE-manrope.txt.
