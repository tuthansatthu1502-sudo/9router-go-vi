<div align="center">

![9router-go](docs/logo.svg)

# 9router-go-vi

### AI Gateway & Bộ tiết kiệm Token đa nhà cung cấp — Bản Việt hóa & Mở rộng (Single Binary)

**Không gián đoạn khi lập trình. Tiết kiệm 20–40% token với RTK Token Saver + tự động dự phòng sang các model miễn phí & chi phí thấp.**

**Kết nối Claude Code, Cursor, Antigravity, Codex, Gemini, OpenCode, Cline, OpenClaw... tới hơn 40 nhà cung cấp AI & 100+ model — không cần cài Node.js khi chạy.**

> **Nguồn gốc (Fork):** Dự án này được **fork từ [luqman-v1/9router-go](https://github.com/luqman-v1/9router-go)** (bản viết lại bằng Go tương thích với [decolua/9router](https://github.com/decolua/9router)), bổ sung lớp giao diện tiếng Việt biên dịch tĩnh và các tính năng mở rộng thực dụng.

[✨ Tính năng đặc biệt](#-tính-năng-đặc-biệt-trong-bản-việt-hóa) • [💡 Tính năng lõi](#-tính-năng-lõi) • [⚡ Bắt đầu nhanh](#-bắt-đầu-nhanh) • [🔄 Dùng chung DB với 9Router](#-dùng-chung-cơ-sở-dữ-liệu-với-9router) • [⚙️ Cài đặt](#-hướng-dẫn-cài-đặt--cấu-hình) • [🇻🇳 Quy trình Việt hóa](README-VI.md)

</div>

---

## ✨ Tính năng đặc biệt trong bản Việt hóa

Ngoài toàn bộ tính năng gốc từ **luqman-v1/9router-go**, `9router-go-vi` được bổ sung và duy trì các cải tiến riêng sau:

- 🇻🇳 **Giao diện tiếng Việt hoàn chỉnh (`build-time`):** Toàn bộ dashboard Svelte 5 (nhãn điều hướng, mô tả khả năng model, gợi ý cấu hình, thông báo thao tác và định dạng ngày giờ) được dịch và rà soát theo ngữ cảnh ngay lúc biên dịch; giữ nguyên tên thương hiệu, mã provider/model, payload API, câu lệnh và dữ liệu người dùng.
- 🧩 **Chọn nhiều model & đồng bộ trực tiếp cho OpenCode:** Trong **CLI Tools → OpenCode**, hỗ trợ chọn hàng loạt model bật/tắt cùng model mặc định/explorer riêng, sau đó ghi thẳng vào cấu hình OpenCode (`opencode.json` / `opencode.jsonc`) bằng bộ chèn JSONC nguyên bản (bảo toàn comment, API key, giới hạn context/output và các model sẵn có ngoài danh sách chọn).
- 🎨 **Khôi phục model ảnh Codex 2.6:** Bổ sung **GPT Image 2.6 Flare** và **GPT Image 2.6 Sunburst** vào mục *Text to Image → OpenAI Codex* (`codex`/`cx`) với đầy đủ tham số và khả năng tương thích.
- 📊 **Cửa sổ quota cho Synthetic & DeepRelay:** Hỗ trợ hiển thị hạn mức tìm kiếm theo giờ / pool tuần cho **Synthetic** và mức chi theo giờ / lịch sử chi tiêu USD cho **DeepRelay**.
- 🛠️ **Sửa kiểm tra kết nối model chat tùy chỉnh (`llm`) & chống ghi đè cache:** Hỗ trợ loại `llm` qua `/v1/chat/completions` khi bấm Kiểm tra (`Test`) trong hộp thoại *Thêm mô hình tùy chỉnh*; đồng thời chặn lượt tải cache cũ ghi đè sau khi đặt các trường về **Tự động** trong hộp thoại *Khả năng của mô hình*.
- 🔒 **Build, kiểm thử E2E & cài đặt an toàn:** Tắt kênh tự cập nhật gốc để tránh bị thay thế bằng binary tiếng Anh; mọi bản phát hành đều phải vượt qua kiểm tra độ phủ dịch, frontend, Go, integration và trình duyệt Chromium trên binary thật qua GitHub Actions, đi kèm installer kiểm tra `SHA-256` và tự sao lưu binary + `data.sqlite` trước khi nâng cấp.

---

## 🤔 Vì sao dùng 9router-go?

Cùng triết lý với [9Router](https://github.com/decolua/9router) nhưng viết bằng **một file nhị phân Go duy nhất** không cần Node.js runtime, phục vụ cả API proxy lẫn dashboard Svelte nhúng sẵn.

**Giải quyết triệt để các điểm nghẽn khi dùng AI code hàng ngày:**

- ❌ Hạn mức gói thuê bao hết hạn lãng phí mỗi tháng
- ❌ Đụng rate limit giữa chừng khi đang làm việc
- ❌ Kết quả công cụ (`git diff`, `grep`, `ls`...) ngốn token quá nhanh
- ❌ Phải đổi thủ công giữa các nhà cung cấp khi nghẽn hoặc hết quota

**Cách `9router-go` xử lý:**

- ✅ **RTK Token Saver** — tự động nén nội dung `tool_result`, giảm 20–40% lượng token đầu vào
- ✅ **Auto Fallback** — tự chuyển tầng Subscription → Chi phí thấp → Miễn phí, không gián đoạn
- ✅ **Combo Routing mở rộng** — hỗ trợ chiến lược theo từng combo: `fallback`, `round-robin`, `sticky`, `capacity` hoặc `fusion`
- ✅ **Đa tài khoản (Multi-account)** — xoay vòng nhiều kết nối trong cùng một nhà cung cấp
- ✅ **Proxy theo từng API key** — gán pool proxy cho từng kết nối riêng lẻ hoặc áp dụng hàng loạt (**Apply Proxy**)
- ✅ **Custom Headers** — thêm HTTP header tùy chỉnh cho nhà cung cấp tương thích (compatible provider)
- ✅ **Thêm provider tùy chỉnh hợp nhất** — một hộp thoại chung cho cả endpoint chuẩn OpenAI và Anthropic
- ✅ **Thống kê sử dụng tùy biến** — phân tích theo mọi khung thời gian (`14d`, `12h`...) thay vì chỉ các mốc cố định
- ✅ **Nhật ký mở rộng** — console log trực tiếp hỗ trợ lọc cấp độ, tìm kiếm và soi payload từng request
- ✅ **Một binary duy nhất** — Go + dashboard nhúng sẵn, tương thích Claude Code, OpenCode, Codex, Cursor, Cline và mọi công cụ CLI

---

## 🔄 Cơ chế hoạt động

```text
┌─────────────┐
│  Công cụ    │  (Claude Code, OpenCode, Codex, OpenClaw, Cursor, Cline...)
│  CLI / IDE  │
└──────┬──────┘
       │ http://localhost:20128/v1 (hoặc :20130/v1)
       ↓
┌───────────────────────────────────────────────────┐
│            9router-go-vi (Smart Router)           │
│  • RTK Token Saver (nén bớt token tool_result)    │
│  • Chuyển đổi giao thức (OpenAI ↔ Claude/Gemini)  │
│  • Theo dõi quota & tự làm mới OAuth token        │
│  • Giao diện quản trị tiếng Việt nhúng sẵn        │
└──────┬────────────────────────────────────────────┘
       │
       ├─→ [Tầng 1: SUBSCRIPTION] Claude Code, Codex, GitHub Copilot, Antigravity
       │   ↓ khi hết quota
       ├─→ [Tầng 2: CHI PHÍ THẤP] GLM, MiniMax, DeepSeek...
       │   ↓ khi chạm ngưỡng ngân sách
       └─→ [Tầng 3: MIỄN PHÍ] Kiro, OpenCode Free, Vertex...

Kết quả: Code liên tục, tối ưu chi phí và tiết kiệm 20–40% token qua RTK
```

---

## 💡 Tính năng lõi

- 🖥️ **Dashboard Svelte 5 gốc (tiếng Việt):** Quản lý nhà cung cấp, OAuth, combo, proxy pool, API key, thống kê sử dụng, quota, cài đặt, gói cước và tùy biến thanh bên.
- 💱 **Hiển thị chi phí đa tiền tệ:** Hỗ trợ USD, VND/IDR/EUR và nhiều đơn vị tiền tệ khác với bảng tỷ giá chỉnh sửa được.
- 🔌 **Đa giao thức:** OpenAI Chat Completions, Claude Messages, Gemini, Ollama-compatible, Responses API, embeddings, tạo ảnh/video/âm thanh và tìm kiếm web.
- 🔁 **Combo thông minh:** Hỗ trợ fallback, round-robin, sticky routing, fusion và tự sắp xếp lại theo khả năng model; tùy chỉnh *Model response timeout* (giây) và thời gian tạm bỏ qua model lỗi (`firstTokenGraceMs`).
- 👥 **Executor theo từng nhà cung cấp:** Tự làm mới OAuth và tự thử lại khi gặp HTTP 401.
- 📡 **Theo dõi thời gian thực:** Luồng SSE cập nhật mức sử dụng, console log trực tiếp và phát hiện đứng luồng (stall detection).
- 💾 **Lưu trữ SQLite WAL:** Bền vững dữ liệu, hỗ trợ outbound proxy, MITM, Docker và biên dịch đa nền tảng.

---

## ⚡ Bắt đầu nhanh

### 1. Chạy từ bản phát hành Việt hóa (Private Releases)

Repo này phát hành binary riêng tư tại mục [Releases](https://github.com/tuthansatthu1502-sudo/9router-go-vi/releases) (tải qua GitHub CLI `gh release download`, đối chiếu mã băm trong `SHA256SUMS.txt`). Quy trình build và cài đặt chi tiết xem tại [README-VI.md](README-VI.md).

Sau khi có file `9router-go`, khởi chạy trực tiếp (mặc định lắng nghe cổng `20130`, dữ liệu tại `~/.9router`):

```bash
./9router-go
# Dashboard: http://localhost:20130 (mật khẩu mặc định khi truy cập localhost: 123456)
```

> **Đang dùng [9Router](https://github.com/decolua/9router) bản gốc?** Trỏ `DATA_DIR` về cùng thư mục dữ liệu cũ — `9router-go` mở trực tiếp file `DATA_DIR/db/data.sqlite` sẵn có. Toàn bộ provider, kết nối, combo, API key và lịch sử sử dụng được giữ nguyên mà không cần bước import.

**Chạy nền & quản lý dịch vụ:**

```bash
9router-go start          # Chạy nền (tương đương --background hoặc -d)
9router-go status         # Xem trạng thái, PID, cổng dashboard và đường dẫn log
9router-go restart        # Khởi động lại tiến trình chạy nền
9router-go logs -n 100    # Xem 100 dòng log gần nhất
9router-go stop           # Dừng tiến trình nền
```

**Tự khởi động cùng hệ thống:**

```bash
9router-go service install     # Tự nhận systemd user, launchd, OpenRC/runit, cron hoặc Windows Task
9router-go service status
9router-go service start
9router-go service restart
9router-go service stop
9router-go service uninstall
```

### 2. Kết nối nhà cung cấp miễn phí

Mở Dashboard → **Nhà cung cấp (Providers)** → kết nối **Kiro AI** hoặc **OpenCode Free** (không cần xác thực).

### 3. Dùng trong công cụ CLI / IDE

```text
Cấu hình OpenCode / Claude Code / Codex / Cursor / Cline:
  Endpoint: http://localhost:20130/v1
  API Key:  [Tạo trong Cài đặt → Khóa API trên dashboard]
  Model:    kr/claude-sonnet-4.5
```

Hoặc cài trực tiếp từ mục **Công cụ CLI (CLI Tools)** trên dashboard Việt hóa (với OpenCode hỗ trợ chọn nhiều model và giữ nguyên các cấu hình sẵn có).

---

## 🔄 Dùng chung cơ sở dữ liệu với 9Router

**Cả `9router` (Next.js) và `9router-go` dùng chung một schema SQLite:**

| Hệ điều hành | Đường dẫn mặc định |
| --- | --- |
| macOS / Linux | `~/.9router/db/data.sqlite` |
| Windows | `%APPDATA%\9router\db\data.sqlite` |
| Docker | `/data/db/data.sqlite` |

- Bạn có thể dừng `9router` rồi bật `9router-go` trên cùng `DATA_DIR` để giữ nguyên toàn bộ dữ liệu cũ.
- Khi cần quay lại `9router` bản gốc, mọi dữ liệu vẫn tương thích (các bảng/cột bổ sung bởi `9router-go` mang tính cộng thêm, không phá hủy dữ liệu cũ).
- Nên sao lưu thư mục DB trước khi thay đổi lớn (`cp -r ~/.9router/db ~/9router-db-backup` sau khi dừng dịch vụ). Chi tiết xem [`DATABASE.md`](DATABASE.md) và [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 📸 Ảnh chụp màn hình

![9router-go dashboard — Giao diện Nhà cung cấp](docs/screenshots/providers.png)

![9router-go dashboard — Thiết lập Endpoint & API key](docs/screenshots/endpoint.png)

---

## ⚙️ Hướng dẫn cài đặt & Cấu hình

### Biên dịch từ mã nguồn

Yêu cầu **Go 1.27+** và **Bun 1.x** (dashboard được nhúng thẳng vào binary Go nên cần build phần web trước):

```bash
git clone https://github.com/tuthansatthu1502-sudo/9router-go-vi.git
cd 9router-go-vi
make web-build   # bun install --frozen-lockfile && bun run build
make build       # nhúng VERSION và dashboard vào binary Go
```

*(Để build đúng bản Việt hóa kèm toàn bộ mod qua GitHub Actions, xem chi tiết trong [`README-VI.md`](README-VI.md).)*

### Tùy chỉnh biến môi trường khi chạy

```bash
PORT=20128 ./9router-go                        # Đổi cổng lắng nghe
DATA_DIR=/home/opc/.9router-go ./9router-go    # Đổi thư mục dữ liệu
DB_PATH=/srv/9router/data.sqlite ./9router-go  # Chỉ định thẳng file SQLite
HOST=127.0.0.1 ./9router-go                    # Chỉ lắng nghe nội bộ sau reverse proxy
```

### 🔑 Đăng nhập Dashboard lần đầu

- **Trên `localhost` (`127.0.0.1`):** Lần đầu dùng mật khẩu mặc định `123456`, sau đó đổi trong **Cài đặt → Hồ sơ**.
- **Trên VPS / Docker / mạng LAN:** Để bảo mật, truy cập từ xa chặn mật khẩu mặc định `123456`. Bạn cần đặt `INITIAL_PASSWORD` trước khi chạy:
  ```bash
  INITIAL_PASSWORD="mat-khau-manh-cua-ban" ./9router-go
  ```
  Hoặc mở SSH port-forwarding (`ssh -L 20130:127.0.0.1:20130 user@vps`) để đăng nhập lần đầu rồi đổi mật khẩu.

### Ví dụ gọi API trực tiếp

```bash
curl http://localhost:20130/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer sk-your-api-key' \
  -d '{"model":"ag/gemini-3.8-flash-high","messages":[{"role":"user","content":"Xin chào"}],"stream":true}'
```

Với client chuẩn Claude Messages: đặt `ANTHROPIC_BASE_URL=http://localhost:20130/v1`.

<details>
<summary><b>Nâng cao: Biến môi trường, API endpoints và xác thực</b></summary>

### Biến môi trường chính

| Biến | Mặc định | Mục đích |
| --- | --- | --- |
| `PORT` | `20130` | Cổng HTTP |
| `HOST` / `BIND_ADDR` | mọi giao diện | Địa chỉ lắng nghe |
| `DATA_DIR` | `~/.9router` (`%APPDATA%/9router` trên Windows) | Thư mục gốc lưu dữ liệu |
| `DB_PATH` | `$DATA_DIR/db/data.sqlite` | Đường dẫn file SQLite |
| `INITIAL_PASSWORD` | chưa đặt (`123456` trên localhost) | Mật khẩu khởi tạo dashboard |
| `RTK_ENABLED` | `true` | Bật nén đầu vào RTK Token Saver |
| `CAVEMAN_ENABLED` / `PONYTAIL_ENABLED` | `false` | Bộ lọc rút gọn phong cách phản hồi |
| `AUTO_UPDATE` | `false` | Tự cập nhật nền (đã tắt mặc định ở bản VI) |
| `HTTP_PROXY` / `HTTPS_PROXY` | mặc định Go | Proxy đầu ra tới nhà cung cấp |
| `PPROF_ENABLED` | `false` | Mở `/debug/pprof/*` (tắt ở môi trường không tin cậy) |
| `TRUST_PROXY` / `TRUST_CLOUDFLARE` | chưa đặt | Tin cậy header IP client từ proxy |
| `TRUSTED_PROXIES` | chưa đặt | Danh sách CIDR/IP của reverse proxy tin cậy |
| `GEMINI_WEB_ROTATION` | `on` | Tự làm mới cookie phiên `gemini-web` chạy nền |

### Các API chính

```text
POST /v1/chat/completions       OpenAI Chat Completions
POST /v1/messages               Claude Messages
POST /v1/responses              Responses API
POST /v1/embeddings             Embeddings
POST /api/chat                  Ollama-compatible chat
GET  /v1/models                 Danh mục model
POST /v1/images/generations     Tạo ảnh
POST /v1/videos/generations     Tạo video
POST /v1/audio/speech           Chuyển văn bản thành giọng nói
POST /v1/audio/transcriptions   Nhận dạng giọng nói
POST /v1/search                 Tìm kiếm web
GET  /api/usage/stream          Luồng SSE thống kê trực tiếp
GET  /health                    Kiểm tra sức khỏe dịch vụ
GET  /api/version               Thông tin phiên bản
```

### Bảo mật & Xác thực

- Công khai: `/health`, tài nguyên HTML/JS/CSS dashboard, `/login`, OAuth callback.
- Các tuyến proxy (`/v1/*`): yêu cầu client API key hợp lệ (`Authorization: Bearer` hoặc `X-API-Key`).
- Các API dashboard: yêu cầu session cookie, CLI token hoặc API key; thao tác nhạy cảm (tắt máy, nhập DB) bắt buộc dùng session cookie hoặc CLI token.

</details>

---

## 📚 Tài liệu tham khảo

- [`README-VI.md`](README-VI.md) — Quy trình dịch, build, kiểm thử và cài đặt bản Việt hóa trên GitHub Actions
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — Kiến trúc định tuyến, nhà cung cấp và cấu trúc runtime
- [`DATABASE.md`](DATABASE.md) — Cấu trúc bảng SQLite & cam kết tương thích
- [`ROADMAP.md`](ROADMAP.md) — Định hướng đề xuất của upstream
- [`CHANGELOG.md`](CHANGELOG.md) — Lịch sử phát hành gốc (kèm mảnh thay đổi trong [`.changes/`](.changes/))
- [`docs/TELEGRAM_RELEASE_NOTIFICATIONS.md`](docs/TELEGRAM_RELEASE_NOTIFICATIONS.md) — Cấu hình thông báo phát hành qua Telegram

## 🙏 Nguồn gốc & Ghi nhận

- **Fork từ:** [luqman-v1/9router-go](https://github.com/luqman-v1/9router-go) — dự án gốc bằng Go mà bản Việt hóa này phát triển tiếp
- **Dựa trên ý tưởng & tương thích dữ liệu với:** [decolua/9router](https://github.com/decolua/9router) — gateway & dashboard Next.js nguyên bản

## 📄 Giấy phép

MIT License — xem [`LICENSE`](LICENSE).
