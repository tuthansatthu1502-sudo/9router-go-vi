# 9router-go — bản giao diện tiếng Việt

Bản phân phối riêng dựa trên các **bản phát hành đã công bố** của `luqman-v1/9router-go`. Giữ giấy phép và ghi nhận tác giả upstream trong `LICENSE`.

## Phạm vi dịch

- Nhãn, hướng dẫn, thông báo của giao diện Svelte và định dạng hiển thị ngày giờ.
- Danh mục `web/scripts/vi/vi.json`; các câu đã rà thủ công nằm trong `reviewed.json` và `reviewed-quality.json`, luôn được ưu tiên khi nhập bản dịch nháp.
- Giữ nguyên tên sản phẩm, mã nhà cung cấp/mô hình, tên trường API, URL, mã lệnh, dữ liệu người dùng và nội dung do nhà cung cấp trả về.
- Thông báo lỗi thô từ dịch vụ ngoài và nhật ký kỹ thuật có thể giữ nguyên ngôn ngữ gốc để tra cứu.

Bản dịch nháp bằng máy chỉ là đầu vào để rà soát, không được workflow tự chấp nhận và phát hành. Kiểm tra tự động xác minh độ phủ danh mục và biến chèn; chúng không thay thế việc đọc và sửa câu theo ngữ cảnh.

## Build và kiểm thử

Thực hiện theo yêu cầu trên GitHub Actions bằng **Build and verify Vietnamese gateway** (`vi-build.yml`). Chọn bản phát hành upstream cần xử lý; workflow xác minh commit thuộc lịch sử `main`, rồi ghép mod riêng và lớp Việt hóa. Nó kiểm tra danh mục, biến chèn, frontend, Svelte, Go, router thật và mở binary bằng Chromium. Số đo tải trang dùng ba ngữ cảnh trình duyệt mới cho mỗi ngôn ngữ; ảnh chụp và số liệu nằm trong artifact.

Plugin thay nội dung giao diện trong lúc biên dịch. Danh mục dịch không được tải từ dịch vụ ngoài ở thời gian chạy; không có bộ quét DOM để thay văn bản người dùng. Các bài kiểm tra bảo toàn khóa cấu hình, giá trị yêu cầu, ID và ví dụ mã nằm trong `web/scripts/vi/catalogue.test.ts`.

## Cập nhật luôn kèm Việt hóa

- Không có lịch kiểm tra upstream. Chỉ chạy build khi người dùng báo có bản mới hoặc yêu cầu rõ ràng. Nếu có câu mới chưa được dịch, workflow dừng và xuất `missing.json`; **không** phát hành bản dịch thiếu.
- Khi đầy đủ bản dịch và vượt toàn bộ kiểm thử, Actions tạo một release riêng tư có binary Linux x64, `SHA256SUMS.txt` và `vi-build.json` ghi nguồn build.
- Không bật timer tự động cài đặt. Trong lượt cập nhật do người dùng yêu cầu, sau khi toàn bộ kiểm thử đạt và release/manifest/checksum được xác minh, agent cài bản mới bằng installer đã kiểm thử. Installer kiểm tra SHA-256, lưu binary và bản sao SQLite bằng API backup, rồi khởi động lại riêng `9router-go.service`.
- Trên VPS dùng `longbox-supervise`, installer xác minh PID, binary và tiến trình cha rồi restart riêng gateway qua supervisor hiện có. Nếu repository công khai, workflow giữ release dưới dạng bản nháp riêng tư; cài bằng `update-install.py --release-tag <tag-đã-xác-minh>`, với đủ các kiểm tra như release thông thường.
- Không dùng `9router-go update` trong quy trình build thủ công vì lệnh này có thể cài release. Khi được yêu cầu build, dispatch `vi-build.yml` trên GitHub Actions cho tag upstream đã xác nhận.
- Nếu kiểm tra sức khỏe thất bại, installer khôi phục binary và lệnh khởi chạy cũ. Bản sao SQLite được giữ để phục hồi có kiểm soát, không tự ghi đè dữ liệu đang hoạt động.
- Kênh tự cập nhật gốc được tắt trong binary VI để tránh thay thế bằng bản không có tiếng Việt. Tác vụ cập nhật không đồng bộ hay sửa danh sách model của OpenCode.

Chỉ phát hành private; tải bằng GitHub CLI đã đăng nhập. Không đưa token GitHub, khóa API hoặc cơ sở dữ liệu vào repository hay artifact.

## Bổ sung bản dịch khi upstream đổi giao diện

Chạy `Vietnamese catalogue` thủ công hoặc dùng báo cáo thiếu của lượt build vừa chạy. Có thể tạo nháp bằng tùy chọn `translate`, tiếp tục cache bằng `resume_run`. Rà câu trong ngữ cảnh tệp/dòng được ghi trong `strings.json`; sửa thuật ngữ và cảnh báo trước khi nhập bằng `python3 scripts/vi/apply-review.py <vi-draft.json>`. Commit danh mục và chạy lại workflow build. Không đánh dấu đã rà chỉ dựa vào việc máy dịch tạo đủ khóa.

Để nhập các câu vừa rà thủ công vào cả danh mục và lớp ưu tiên, dùng `python3 scripts/vi/apply-review.py --reviewed <cac-cau-da-ra.json>`. Báo cáo độ phủ kiểm tra cả nhãn, gợi ý động, cảnh báo và thông báo thao tác; kiểm thử Chromium còn xác nhận thông báo lưu cấu hình OpenCode và hướng dẫn giữ token đã được dịch.
