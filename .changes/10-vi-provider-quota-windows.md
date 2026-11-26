### Bổ sung cửa sổ quota Synthetic và DeepRelay

- Port hành vi quota đã merge ở `decolua/9router@db83e88`: Synthetic có hạn mức tìm kiếm theo giờ và pool tuần; DeepRelay có mức chi mỗi giờ và lịch sử chi tiêu tùy chọn, hiển thị USD. Giữ tên và cách hiển thị số dư ví, hạn mức subscription đã có trong Go.
- Loại bỏ các mod nút bút chì chỉnh model riêng trước đây (`compatible-model-edit`, `antigravity-catalog-edit`, `all-provider-model-edit`) để dùng lại đúng cơ chế chỉnh model tùy chỉnh của upstream cùng hộp thoại **Khả năng của mô hình** trong `9router-go` `v1.9.17`.
- Kiểm tra hồi quy bao gồm cửa sổ quota thiếu/hết và lịch sử chi tiêu lỗi trên Go và Chromium.
