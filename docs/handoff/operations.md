# Halora — Hướng dẫn vận hành

Tài liệu này tập hợp hướng dẫn cài đặt, phát triển, chạy Docker, sao lưu và phục hồi được tách từ README ngày 21/10/2026. Đặc tả yêu cầu và tiêu chí nghiệm thu nằm trong [README — SRS](../../README.md); kiến trúc hiện tại tại [system.md](../architecture/system.md).

Các cổng 8081 và đường dẫn máy Windows trong ví dụ là thông tin máy bàn giao; cổng mặc định trong Compose là 8080 cho admin và 8082 cho storefront. Cấu hình thực tế lấy từ file cục bộ. Những kết quả kiểm tra hoặc cách xử lý có ghi ngày là lịch sử, không xác nhận trạng thái runtime hiện tại. Không có tài khoản hoặc dữ liệu nghiệp vụ mặc định khi cài mới; chỉ chạy bootstrap khi người vận hành chủ động cần tạo quản trị lần đầu.

## Chạy hằng ngày trên máy hiện tại (Windows)

### Mobile Expo với backend Docker

Xem [hướng dẫn mobile Docker](../../halora-mobile/docs/docker.md). Tại root, mọi lần khởi động/rebuild dùng duy nhất `pnpm docker:rebuild`. Lệnh tự nhận IPv4 Wi-Fi/Ethernet hiện tại, luôn build đủ API, hai web và app, rồi chờ healthcheck/readiness. Cần Docker Desktop Linux Engine sẵn sàng và đã đăng nhập Expo CLI một lần theo tài liệu mobile; không nhập IP hoặc thêm cờ mỗi lần chạy. Script dùng Compose gốc + overlay mobile, API cổng 3000 và Metro cổng 8084 tại IP LAN. PostgreSQL chỉ ở mạng Docker, tránh xung đột cổng 5432 với PostgreSQL Windows. Giữ volume database/uploads, không bootstrap hoặc reset. Điện thoại cùng Wi-Fi dùng Expo Go SDK 58; trên iPhone đăng nhập cùng tài khoản Expo CLI. Expo project liên kết là `springle102s-team/halora-system`; database tiếp tục thuộc backend, không đưa credential database vào app.

### Chạy web quản trị và backend

Mở Docker Desktop, chờ Linux Engine sẵn sàng, rồi mở PowerShell:

```powershell
cd "C:\Users\anhxu\OneDrive\Desktop\halora-system"
pnpm docker:rebuild
```

Mở [web quản trị](http://localhost:8081) và đăng nhập bằng tài khoản đã tạo. Database chạy trong Docker; không cần mở PostgreSQL trên Windows. Các lần chạy sau không cần cài lại dependency hoặc chạy bootstrap.

Khi có sửa code và muốn cập nhật bản Docker, chạy:

```powershell
pnpm docker:rebuild
```

Sau khi cập nhật giao diện, nhấn **Ctrl + F5** trên trình duyệt. Có thể kiểm tra dịch vụ bằng `docker compose ps -a`; `migrate` kết thúc với mã 0 là bình thường.

### Chạy web khách hàng

Sau khi Docker Engine sẵn sàng, tại thư mục project:

```powershell
pnpm docker:rebuild
```

Mở [web khách hàng](http://localhost:8082). Đăng ký hoặc đăng nhập bằng tài khoản CUSTOMER hiện có. Biểu tượng giỏ hàng trên thanh đầu trang mở giỏ và hiển thị số lượng sau đăng nhập. Web hỗ trợ sản phẩm/SKU, tìm/lọc/phân trang, giỏ hàng và chọn từng mặt hàng, địa chỉ, voucher, báo giá, đặt COD/chuyển khoản, xem/hủy đơn chờ, hồ sơ và mật khẩu. Tài khoản nhân viên đăng nhập ở web quản trị.

Cổng khách hàng được đặt qua `STOREFRONT_PORT` (mặc định 8082). `STOREFRONT_ORIGIN` phải khớp địa chỉ trình duyệt; Compose dùng origin này cho CORS và link reset mật khẩu. Chạy bằng HTTPS khi triển khai thật và đặt `COOKIE_SECURE=true`. Trình duyệt cần Web Locks (Chrome/Edge/Safari hiện đại) để điều phối phiên nhiều tab; HTTP chỉ dùng trên localhost khi phát triển.

Chạy code trên host khi API đã có ở cổng 3000:

```powershell
pnpm --filter @halora/api-client build
pnpm dev:storefront
```

Mở [web khách hàng development](http://localhost:5174). Vite proxy API/media; không cần Expo, máy ảo hay adb. Nếu `.env` cũ còn `CUSTOMER_RESET_URL=halora://reset-password`, đổi thành `http://localhost:5174/reset-password` khi chạy API trên host; Compose đã dùng URL web theo `STOREFRONT_ORIGIN`.

### Dừng khi dùng xong

Nhấn **Ctrl + C** ở cửa sổ chạy Vite để dừng web development. Tại thư mục project, dừng các dịch vụ Docker bằng:

```powershell
docker compose stop
```

Database và ảnh vẫn được giữ trong Docker volume cho lần chạy tiếp theo. Không dùng `docker compose down --volumes` để dừng hằng ngày.

## Cài đặt lần đầu với Docker

Cần Node.js 24, pnpm 11.25.0 và Docker Desktop chạy Linux containers (Compose 2.24.4 trở lên để dùng cấu hình development). Tại thư mục gốc:

```powershell
pnpm install --frozen-lockfile
pnpm setup:local
docker compose config --quiet
pnpm docker:rebuild
docker compose ps -a
pnpm db:bootstrap:docker
```

`setup:local` chỉ tạo `.env` và `.local/bootstrap-admin.env` nếu chưa có, sinh mật khẩu/JWT/quote secret ngẫu nhiên. Bootstrap tạo quản trị thật theo file cục bộ; chạy lại không đổi mật khẩu tài khoản đã có. Xem username/password trong `.local/bootstrap-admin.env`, không gửi file lên Git. Email `@halora.test` được sinh theo yêu cầu thông tin ngẫu nhiên; có thể sửa trước bootstrap hoặc cập nhật hồ sơ bằng thông tin thực sau đăng nhập.

| Dịch vụ | Địa chỉ |
|---|---|
| Web quản trị (cổng mặc định) | http://localhost:8080 |
| Web khách hàng (cổng mặc định) | http://localhost:8082 |
| Swagger (cổng mặc định) | http://localhost:8080/api/docs |
| Liveness / readiness | `/api/v1/health`, `/api/v1/ready` trên cổng web |
| Mailpit xem email reset | http://localhost:8025 |

Database/SMTP chỉ mở trong mạng Compose ở bản build. `migrate` chạy một lần; API chờ khởi tạo schema thành công, web chờ API healthy. Database dùng named volume tại `/var/lib/postgresql`; ảnh dùng volume riêng. API runtime chạy bằng user `node`.

Nếu cổng 8080 đang được sử dụng, đổi đồng thời `WEB_PORT`, `DEMO_PUBLIC_BASE_URL`, `DEMO_STAFF_RESET_URL` và thêm origin mới vào `CORS_ORIGINS` trong `.env`. Xem `verification.md` để biết cổng đã chọn trên máy bàn giao.

```powershell
docker compose logs --tail=100 api migrate admin db mailpit
docker compose stop
docker compose start
```

Không xóa volume để sửa lỗi khởi động. Đổi mật khẩu trong `.env` không đổi mật khẩu PostgreSQL đã khởi tạo. `COOKIE_SECURE=false` dành cho HTTP cục bộ; triển khai HTTPS cần đặt `true`, đổi public/reset URL, origin và SMTP thật.

Sau khi sửa giao diện và đang chạy bản build Docker, cập nhật riêng web bằng:

```powershell
docker compose build admin
docker compose up -d --no-deps --wait admin
```

Tải lại trang bằng `Ctrl+F5` để nhận giao diện mới.

## Lỗi «Nguồn yêu cầu không được phép» khi đăng nhập

HTTP 403 này do Origin của trang chưa nằm trong danh sách tin cậy của API. Origin gồm giao thức, tên máy và cổng; `localhost` và `127.0.0.1` là hai origin riêng. `setup:local` giữ nguyên `.env` đã tồn tại, nên cấu hình từ trước khi thêm storefront có thể thiếu cổng 8082 và còn `STOREFRONT_ORIGIN=http://localhost:5174` dù đang chạy bản Docker.

Với bản Docker cục bộ, đặt `STOREFRONT_ORIGIN=http://localhost:8082` (hoặc origin ứng với `STOREFRONT_PORT` thực tế). Thêm các origin web đang sử dụng vào `CORS_ORIGINS`, giữ những origin tin cậy hiện có; nếu dùng cả hai tên máy, thêm cả `http://localhost:8082` và `http://127.0.0.1:8082`. Web quản trị cũng cần origin ứng với `WEB_PORT` thực tế (máy bàn giao dùng 8081). Khi chạy development, dùng cổng 5173/5174 tương ứng.

Áp dụng thay đổi biến môi trường bằng cách tạo lại riêng container API:

```powershell
docker compose config --quiet
docker compose up -d --no-deps --wait api
```

`docker compose restart api` chỉ khởi động lại với cấu hình cũ, không nạp biến môi trường mới từ `.env`. Sau đó tải lại trang và đăng nhập. Giữ kiểm tra Origin/Fetch Metadata và danh sách nguồn cụ thể; không mở wildcard để xử lý lỗi này.

## Lỗi Bad Gateway khi đăng nhập

Kiểm tra `docker compose ps -a` và `http://localhost:<WEB_PORT>/api/v1/ready` (máy hiện dùng cổng 8081). Readiness phải trả HTTP 200. Healthcheck web kiểm tra cả trang HTML và đường proxy tới API.

Nginx dùng DNS nội bộ Docker và tự cập nhật địa chỉ API khi container được tạo lại; pg pool xử lý kết nối chờ bị đóng khi PostgreSQL khởi động lại. Sau khi lấy bản sửa cấu hình/mã backend, cập nhật bằng `pnpm docker:rebuild`. Với container web còn dùng cấu hình cũ, `docker compose exec admin nginx -s reload` có thể khôi phục kết nối tạm thời. Không cần đổi mật khẩu hay xóa volume để xử lý lỗi proxy này.

## Docker Desktop chưa chạy trên Windows

Nếu `docker compose` báo `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`, mở Docker Desktop từ **Start Menu** và chờ Linux Engine sẵn sàng. Khi chạy từ Codex trên Windows, dùng Windows Explorer để mở ứng dụng theo ngữ cảnh Windows thông thường:

```powershell
$dockerApp = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
Start-Process -FilePath "$env:WINDIR\explorer.exe" -ArgumentList ('"' + $dockerApp + '"') -WindowStyle Hidden
# Chờ Docker Desktop báo Engine running, rồi kiểm tra:
docker version
```

Đường dẫn trên dành cho bản Docker cài theo user trên máy hiện tại; bản cài toàn máy thường ở `C:\Program Files\Docker\Docker\Docker Desktop.exe`. Chỉ chạy lại `pnpm docker:rebuild` khi `docker version` hiển thị cả **Client** và **Server**. Sau đó kiểm tra `docker compose ps -a`; lỗi thiếu pipe không cần reset database hoặc xóa volume.

Lỗi đã xử lý trên máy này ngày 17/10/2026: backend dừng ở `sailor-ingest.sock` với thông báo `The file cannot be accessed by the system`, còn tiến trình cũ khiến lần mở tiếp theo chỉ gửi lệnh cho backend đang kẹt. Đóng các tiến trình Docker Desktop/backend cũ rồi mở lại qua Explorer đã khôi phục Engine; không sửa socket, WSL registration hoặc file VHDX. Có [báo cáo cùng hiện tượng khi khởi chạy từ Codex](https://github.com/openai/codex/issues/52698); đây là workaround đã kiểm tra tại máy, không phải yêu cầu cài lại Docker.

## Phát triển

### Chạy trực tiếp trên Windows, không dùng Docker

Project giữ pnpm workspace và lockfile; có thể dùng `npm run dev` làm lệnh khởi động. Cần Node.js 24, pnpm theo phiên bản trong `package.json`, PostgreSQL 18 và SMTP thật để gửi email đặt lại mật khẩu. Không dùng `npm install` hoặc tạo thêm `package-lock.json`; cài dependency bằng `pnpm install --frozen-lockfile`.

1. Tạo database và tài khoản PostgreSQL riêng bằng pgAdmin hoặc psql. Không dùng tài khoản PostgreSQL quản trị cho API. PostgreSQL trên host và PostgreSQL trong Docker là hai instance độc lập; kiểm tra cổng thực tế trước khi cấu hình.
2. Chạy `npm run setup:local` nếu chưa có `.env`, rồi sửa kết nối trong `.env` để khớp PostgreSQL trên máy:

   ```dotenv
   DB_HOST=127.0.0.1
   POSTGRES_PORT=5432
   POSTGRES_DB=halora
   POSTGRES_USER=halora_app
   POSTGRES_PASSWORD=<mật khẩu tài khoản PostgreSQL trên máy>
   PUBLIC_BASE_URL=http://localhost:3000
   STAFF_RESET_URL=http://localhost:5173/reset-password
   CUSTOMER_RESET_URL=http://localhost:5174/reset-password
   COOKIE_SECURE=false
   ```

   Nếu có `DATABASE_URL`, backend ưu tiên giá trị này; cập nhật hoặc bỏ giá trị cũ để các biến PostgreSQL phía trên có hiệu lực. Giữ secrets JWT/quote đã tạo. Backend hiện cấu hình SMTP bằng `SMTP_HOST`, `SMTP_PORT`, không có cấu hình tài khoản hoặc TLS trong transport; khi phát triển có thể dùng Mailpit chạy trực tiếp trên máy tại 127.0.0.1:1025. Nhà cung cấp SMTP yêu cầu xác thực cần bổ sung tích hợp hoặc relay phù hợp. Không có SMTP thì chức năng gửi email chưa hoạt động.
3. Với database mới, chạy `npm run db:init` (`db:migrate` là bí danh tương thích). Chỉ chạy `npm run db:bootstrap` khi cần tạo quản trị lần đầu; thông tin lấy từ `.local/bootstrap-admin.env`, không tự đổi mật khẩu tài khoản hiện có. Schema không nạp sản phẩm/đơn hàng.
4. Khởi động từ thư mục gốc:

   ```powershell
   npm run dev
   ```

Lệnh build API client trước, sau đó chạy API bằng tsx watch và hai web bằng Vite cùng lúc. Web quản trị: http://localhost:5173; khách hàng: http://localhost:5174; API: http://localhost:3000/api/v1. Nhấn Ctrl+C để dừng. Khi sửa package API client, chạy lại `npm run dev` để build lại package dùng chung. Các lệnh riêng `npm run dev:api`, `npm run dev:admin`, `npm run dev:storefront` vẫn dùng được.

Lệnh dev không khởi động/dừng Docker, tự tạo database, migrate, bootstrap hay chuyển dữ liệu. Dữ liệu hiện tại trong volume Docker không tự xuất hiện trên PostgreSQL Windows; cần backup/restore riêng nếu muốn dùng tiếp. Ảnh Docker cũng cần được sao chép riêng vào `.local/uploads` hoặc `UPLOAD_DIR`; không sửa URL/snapshot giao dịch để thay cho việc chuyển file. Trong lượt thêm lệnh dev này chưa chuyển dữ liệu/ảnh hoặc thay đổi `.env`.

### Chạy bằng Docker

Chạy toàn bộ dịch vụ có hot reload:

```powershell
docker compose -f compose.yaml -f compose.dev.yaml config --quiet
docker compose -f compose.yaml -f compose.dev.yaml up --build -d
```

Web quản trị tại http://localhost:5173, web khách hàng tại http://localhost:5174, API tại http://localhost:3000/api/v1, PostgreSQL tại `127.0.0.1:5433`, SMTP tại `127.0.0.1:1025`. Tài khoản/database lấy từ `.env`. Kết nối SQL trong container không đưa mật khẩu lên dòng lệnh:

```powershell
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Hoặc chỉ chạy hạ tầng bằng Docker rồi chạy code trên máy:

```powershell
docker compose -f compose.yaml -f compose.dev.yaml up -d db mailpit
pnpm db:migrate
pnpm db:bootstrap
pnpm dev:api
# Terminal riêng
pnpm dev:admin
# Terminal riêng
pnpm dev:storefront
```

Web mặc định gọi `/api/v1` cùng origin; Vite proxy tới `http://127.0.0.1:3000`. Trong Docker proxy tới `http://api:3000`. Chỉ đặt `VITE_API_BASE_URL` khi cố ý tách origin và đã cấu hình CORS. Không chứa secret trong biến `VITE_*`/`EXPO_PUBLIC_*`.

## Nhập biến thể trên web quản trị

Trong chi tiết sản phẩm, chọn **Thêm biến thể mới**. Chỉ cần tên biến thể, giá bán, ngưỡng cảnh báo tồn và trạng thái. Mã SKU để trống được cấp tự động; màu sắc, dung tích, khối lượng và giá vốn tham khảo có thể bỏ trống. Nhập tiền VND bằng các chữ số liền nhau, ví dụ `287100`, không dùng dấu chấm/phẩy. Form báo định dạng tiền ngay tại ô nhập và hiển thị lỗi trường do API trả về. Tạo biến thể chưa tăng tồn kho; nhập hàng bằng phiếu nhập và ghi nhận phiếu để cộng kho.

Các ô ghi **Tùy chọn** trên web quản trị được phép bỏ trống cả khi tạo và khi sửa. Xóa nội dung rồi lưu sẽ xóa giá trị tùy chọn tương ứng; giới hạn bằng `0` khác với để trống. Các trường bắt buộc vẫn phải nhập theo nhãn trên form. Phạm vi rà soát từng form, quy tắc tiền/ảnh và cách gửi dữ liệu: [kiểm tra form quản trị](../../docs/handoff/admin-form-validation.md).

## Database: một file SQL

ERD đầy đủ để dán trực tiếp vào Mermaid: [halora-erd.mmd](../../docs/architecture/halora-erd.mmd), gồm 45 bảng, 420 cột và 74 khóa ngoại từ schema hiện tại.

`database/schema.sql` là nguồn duy nhất cho toàn bộ bảng, domain, khóa ngoại, chỉ mục, hàm, trigger, view API, quyền/vai trò cố định và bộ đếm mã từ 0. Không chứa tài khoản, mật khẩu hoặc dữ liệu nghiệp vụ.

```powershell
pnpm db:init
# Bí danh cũ vẫn được hỗ trợ:
pnpm db:migrate
```

Lệnh cài file trong một transaction và khóa advisory để hai tiến trình không khởi tạo trùng. Bảng `pgmigrations` giữ một dòng `schema.sql:<SHA-256>`; chạy lại cùng nguồn không sửa dữ liệu. Nếu nguồn đổi hoặc database còn baseline migration cũ, lệnh dừng với lỗi, không tự reset hay áp lại DDL. Việc đổi cấu trúc database đang sử dụng phải được sao lưu và có quy trình chuyển đổi riêng được duyệt; không có cơ chế nâng cấp tự động từ baseline cũ.

Có thể cài trực tiếp vào **database trống** bằng `psql --single-transaction --set ON_ERROR_STOP=1 --file database/schema.sql` với kết nối qua biến môi trường PostgreSQL. Lần `db:init` sau import ghi checksum cho baseline. Tạo admin bằng lệnh bootstrap riêng.

Để bật mã voucher tự đặt trên database đã cài, sau sao lưu và đối chiếu baseline chạy riêng `pnpm db:upgrade-voucher-codes`; không chạy lại toàn bộ SQL. Lệnh chuyển đổi check/hàm bộ đếm trong transaction, giữ dữ liệu cũ và cập nhật SHA-256; không tự chạy khi khởi động. Cách chạy trong Docker và xử lý baseline đã xuất lại nằm trong [bàn giao form voucher](../../docs/handoff/voucher-program-form.md#database-đã-cài).

```powershell
# Cần pg_dump 18 trong PATH hoặc PG_DUMP_PATH; chỉ xuất cấu trúc/quyền hệ thống
pnpm db:export-schema
# TEST_DATABASE_URL phải trỏ PostgreSQL riêng có quyền CREATEDB
pnpm db:verify-schema
```

Xuất schema chỉ ghi đè file SQL duy nhất, loại dữ liệu nghiệp vụ và đưa bộ đếm trong bản xuất về 0; không thay bộ đếm database nguồn. Sau khi sửa/xuất SQL, cần kiểm thử trên database trống trước khi cài đặt. `db:verify-schema` so sánh import trực tiếp với bộ khởi tạo và kiểm tra khởi động lặp, không xuất lại file nguồn.

## Backup và restore

```powershell
pnpm db:backup:docker
pnpm db:restore-check:docker C:\duong-dan\halora-system\.local\backups\ten-file.dump
```

Backup dùng `pg_dump -Fc` trong container rồi chép nhị phân ra `.local/backups`, tránh pipeline văn bản PowerShell. Lệnh kiểm tra restore tạo database `halora_restore_<uuid>` riêng, phục hồi và kiểm tra baseline schema rồi xóa đúng database thử đó. Không thay thế database ứng dụng.

Phục hồi vận hành: dừng API/web, tạo database mới với tên do người vận hành chọn, chép backup bằng `docker compose cp`, chạy `pg_restore --exit-on-error --no-owner -U <user> -d <database-mới> /tmp/<file.dump>`, kiểm tra số liệu rồi đổi `POSTGRES_DB` cho API/migrate sang database mới. Giữ database cũ để quay lại. Sao lưu `.env` bằng kênh bảo mật riêng và sao lưu ảnh cùng thời điểm:

```powershell
docker compose exec -T api tar -C /app/.local/uploads -czf /tmp/halora-uploads.tar.gz .
docker compose cp api:/tmp/halora-uploads.tar.gz .local/backups/halora-uploads.tar.gz
```

## Kiểm chứng

```powershell
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```

`lint` hiện kiểm tra TypeScript, chưa có ESLint riêng. Không có `TEST_DATABASE_URL` thì chỉ test tính tiền chạy; tích hợp báo skipped. Để chạy đủ, đặt trong `.env.test.local` (Git bỏ qua) hoặc biến môi trường:

```dotenv
TEST_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:5433/postgres
MAILPIT_TEST_URL=http://127.0.0.1:8025
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
```

User kiểm thử cần quyền tạo database. Mỗi lần chạy tạo `halora_test_<uuid>`, nhập dữ liệu kiểm chứng qua API thật và xóa database riêng khi hoàn tất. Không đưa dữ liệu kiểm thử vào database `halora`.

```powershell
$env:HALORA_BROWSER_TEST='true'
pnpm test
pnpm db:verify-schema
```

Chrome cần cài trên máy; Linux CI dùng Playwright Chromium. Kiểm thử bao gồm bootstrap, cookie refresh/replay, quyền và sở hữu, SMTP reset một lần, tính tiền, voucher/SKU cuối đồng thời, snapshot lịch sử, nhập/xuất/hủy lặp, thanh toán/hoàn tiền, hóa đơn, báo cáo, PDF/XLSX, upload và web gọi API thật. Kết quả thực tế ghi tại [verification.md](../../docs/handoff/verification.md).

## Phân quyền tài khoản — chuyển đổi riêng

Bản ngày 05/11/2026 thêm account_permission_overrides. Trước khi chạy API mới trên database hiện hữu, sao lưu và chạy `pnpm db:upgrade-account-access` trên kết nối đã kiểm tra; không dùng db:init để áp lại schema. Quy trình Compose, kiểm tra baseline và giới hạn rollback tại [account-access.md](account-access.md#chuyển-đổi-database-hiện-hữu). Vai trò/quyền đã gán và mọi dữ liệu hiện hữu được giữ; bảng mới ban đầu rỗng.
