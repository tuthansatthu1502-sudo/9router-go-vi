### Giữ mod chọn model OpenCode qua đợt tách API client

- Chuyển phần khai báo kiểu dữ liệu chọn nhiều model OpenCode sang `web/src/api/types.ts`, theo cấu trúc mới của upstream v1.9.18-exp.2.
- Giữ nguyên API và mod chọn model OpenCode; không đưa lại các mod nút bút chì chỉnh model đã loại bỏ.
- Bổ sung bản dịch đã rà cho bước xác minh AutoClaw và nhãn bộ phát hiện thông tin bí mật.
- Xác minh patch overlay áp dụng trên source exp.2; các gate build và trình duyệt chạy trên GitHub Actions.
