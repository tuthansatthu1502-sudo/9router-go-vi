### Chỉnh model ở mọi nhà cung cấp và bổ sung cửa sổ quota

- Mọi model trong danh mục hoặc vừa thêm đều có nút bút; chỉnh tên, khả năng và giới hạn token theo đúng nhà cung cấp và ID model. Model ảnh, embedding và âm thanh giữ nguyên loại và dữ liệu riêng khi lưu.
- Model danh mục dùng kho chỉnh sửa riêng, không tạo model tùy chỉnh trùng; giữ các chỉnh sửa Antigravity cũ qua khởi động lại. Đây là mod riêng của bản VI theo yêu cầu người vận hành.
- Port hành vi quota đã merge ở decolua/9router@db83e88: Synthetic có hạn mức tìm kiếm theo giờ và pool tuần; DeepRelay có mức chi mỗi giờ và lịch sử chi tiêu tùy chọn, hiển thị USD. Giữ tên và cách hiển thị số dư ví, hạn mức subscription đã có trong Go.
- Kiểm tra hồi quy bao gồm phạm vi provider, lưu và nạp lại, không tạo bản ghi trùng, từ chối giới hạn không hợp lệ, cửa sổ quota thiếu/hết và lịch sử chi tiêu lỗi; kiểm tra Chromium trên binary thực.
