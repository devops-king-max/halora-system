# Halora

Các bảng danh sách quản trị sắp xếp tăng dần theo mã hiển thị: mã tài khoản/hồ sơ/loại sản phẩm/thương hiệu/sản phẩm/nhà cung cấp/khuyến mãi/banner, mã đơn hàng/hóa đơn/phiếu nhập/điều chỉnh và SKU trong bảng tồn kho, biến thể, cung ứng. Thứ tự được xử lý tại API trước phân trang, so sánh phần số để SP99 đứng trước SP100. Lịch sử biến động kho giữ thứ tự thời gian; thứ tự banner trên web khách hàng vẫn theo cấu hình hiển thị.

Web quản trị, web khách hàng và API dùng chung cho hệ thống bán mỹ phẩm. Backend triển khai 12 nhóm chức năng theo [OpenAPI](docs/api/openapi.yaml), không tự tạo dữ liệu nghiệp vụ khi khởi động.

| Thành phần | Công nghệ / vị trí |
|---|---|
| Web quản trị | React 18, Vite 6, Ant Design 5 — `apps/admin` |
| Web khách hàng | React 18, Vite 6, React Router, responsive — `apps/storefront` |
| API | NestJS 11, Node.js 24, TypeScript, SQL tham số hóa — `apps/api` |
| API client chung | TypeScript ESM — `packages/api-client` |
| Database | PostgreSQL 18 — duy nhất `database/schema.sql` |
| Vận hành | Docker Compose, Nginx, Mailpit — `infra/docker` |

Quy ước trong [AGENTS.md](AGENTS.md); ERD và từ điển dữ liệu trong [database.md](docs/architecture/database.md); nghiệp vụ, bảo mật và báo cáo trong [backend.md](docs/architecture/backend.md).

Web khách hàng đã triển khai tại `apps/storefront`, dùng lại API và dữ liệu hiện có. Xem [kiến trúc và phạm vi chuyển đổi](docs/architecture/customer-web-migration.md), [mapping màn hình/API](docs/handoff/screen-api-mapping.md) và [kết quả kiểm chứng](docs/handoff/verification.md). Mã nguồn native, script Android/Expo, tham chiếu Docker/CI và dependency mobile đã được gỡ. Workspace dùng pnpm isolated và chỉ còn API, hai web cùng API client.

Mỗi tài khoản, gồm quản trị viên, nhân viên và khách hàng, có thể sửa họ tên, email và số điện thoại của chính mình. Web: mở menu tài khoản → **Hồ sơ tài khoản**; web khách hàng: **Tài khoản** → **Thông tin cá nhân**. Lưu thành công cập nhật tên hiển thị; tên đăng nhập, vai trò và trạng thái không thuộc form này. Trang hồ sơ không hiển thị danh sách mã quyền.

## Cấp tài khoản từ web quản trị

Quản trị viên vào **Tài khoản → Cấp tài khoản**, chọn **Khách hàng** hoặc **Nhân viên**, nhập tên đăng nhập, email và mật khẩu khởi tạo từ 10 đến 128 ký tự. Form luôn tạo hồ sơ mới cùng tài khoản, không có bước chọn hồ sơ đã tồn tại. Khách hàng nhập thêm họ tên/điện thoại; hệ thống tạo hồ sơ khách, giỏ hàng và vai trò Khách hàng. Nhân viên nhập họ tên, điện thoại và chọn vai trò; không nhập vị trí/chức vụ riêng. Vai trò có thể chọn ngay hoặc gán sau. Nhân viên đăng nhập ở web quản trị, khách hàng ở web khách hàng. Tài khoản/hồ sơ được lưu cùng giao dịch, không thay mật khẩu hoặc cấp chồng lên tài khoản đã có. Mật khẩu không được ghi vào localStorage hay trả lại trong danh sách tài khoản.

Nhân viên đang hoạt động cũng được vào **Tài khoản → Cấp tài khoản khách hàng**, kể cả khi chưa được gán vai trò. Nhân viên chỉ cấp được tài khoản khách hàng; cấp tài khoản nhân viên vẫn dành riêng cho ADMIN. Nhân viên không có quyền xem danh sách tài khoản sẽ chỉ thấy màn hình cấp khách hàng; quyền xem tài khoản, đổi trạng thái và gán vai trò giữ theo bộ quyền hiện tại.

## Giới hạn mua theo ngưỡng cảnh báo kho

Số lượng khách có thể mua của mỗi SKU bằng `max(0, tồn kho − ngưỡng cảnh báo)`. Tồn 50 và ngưỡng 10 cho mua tối đa 40; từ 41 đến 50 bị chặn. Khi tồn bằng hoặc thấp hơn ngưỡng, web báo hết hàng. Ngưỡng 0 cho phép mua hết tồn thực tế. Web dùng `availableQuantity` cho giới hạn mua, còn quản trị vẫn hiển thị tồn thực tế. Backend kiểm tra số lượng cộng dồn trong giỏ, báo giá, tạo/sửa đơn và xác nhận đơn. Đơn chờ chưa giữ kho; xác nhận kiểm tra lại trong transaction để tránh bán phần tồn cần giữ khi nhiều đơn cùng xử lý.

## Đơn giá phiếu nhập hàng

Phiếu nhập chỉ cần chọn nhà cung cấp, SKU đang cung ứng và số lượng. Giá vốn báo giá hiển thị để đối chiếu, không có ô nhập giá. Backend lấy `quotedCostPrice` từ đúng liên kết nhà cung cấp–SKU khi tạo hoặc lưu sửa bản nháp, lưu `unitCost`/thành tiền/tổng phiếu làm snapshot. Thay đổi báo giá không tự đổi phiếu đã lưu; ghi nhận nhập kho giữ giá trên phiếu. Request mỗi dòng chỉ gửi `variantId` và `quantity`; không nhận `unitCost` từ máy khách.

## Nhập giá sản phẩm

Tại **Sản phẩm → Thêm sản phẩm mới**, mặc định chọn **Không có biến thể**: nhập giá bán ngay trong form, giá vốn tham khảo có thể để trống. Hệ thống tạo sản phẩm và một SKU cùng giao dịch, tồn kho ban đầu bằng 0. Với **Có nhiều biến thể**, nhập giá từng biến thể sau khi tạo. Sản phẩm đã tạo nhưng chưa có SKU có nút **Thiết lập giá bán** trên trang chi tiết; sản phẩm có một SKU có nút **Chỉnh sửa giá bán**. Thay giá không thay đổi tồn kho hoặc giao dịch cũ.

Trong **Phiếu nhập hàng**, mỗi dòng chọn một **Biến thể / SKU**. Ô chọn hiện mã SKU và tên biến thể, danh sách xổ xuống ghi tên sản phẩm riêng bên dưới. Ô biến thể, số lượng và giá báo chỉ đọc thẳng hàng trên màn hình rộng; màn hình nhỏ tách dòng để dễ nhập. Muốn nhập nhiều màu/dung tích của cùng sản phẩm thì thêm một dòng cho từng biến thể, nhập số lượng; giá vốn lấy riêng theo liên kết cung ứng của mỗi SKU. Tạo bản nháp chưa tăng tồn; ghi nhận phiếu mới tăng tồn đúng từng SKU.

Chọn nhà cung cấp trước; danh sách SKU chỉ gồm liên kết cung ứng đang hoạt động của nhà cung cấp đó. Nếu chưa có SKU, mở **Liên kết SKU với nhà cung cấp** ngay trong form (tab mới), thêm SKU và giá vốn báo giá, rồi quay lại bấm **Làm mới SKU**. Đổi nhà cung cấp sẽ bỏ lựa chọn SKU cũ và giữ số lượng; giá báo hiển thị theo SKU mới được chọn. API báo lỗi ở dòng hàng cụ thể nếu liên kết thiếu hoặc đã ngừng, giữ form để sửa; không tự tạo liên kết cung ứng.

## Khuyến mãi trong quy trình mua hàng

Tại danh sách Khuyến mãi, nút **Chỉnh sửa** mở thông tin chương trình và các trường cấu hình giảm giá trực tiếp trong một form, lưu bằng **Lưu thay đổi**. Không còn bảng ưu đãi, nút Thêm ưu đãi hoặc thao tác lưu ưu đãi riêng. Khi chọn Theo sản phẩm, ô **Sản phẩm áp dụng** và biến thể nằm ngay dưới loại/tên chương trình, trước mô tả và thời gian. Admin tạo chương trình PRODUCT/ORDER/VOUCHER và cấu hình ưu đãi ngay trong form theo loại; hỗ trợ giảm phần trăm hoặc tiền cố định, trần giảm, ngưỡng và giới hạn lượt. Voucher một mã dùng bốn nhóm: thông tin chương trình, thiết lập giảm, giới hạn sử dụng, thời gian/trạng thái. Chỉ có một ô **Giá trị giảm** theo % hoặc VNĐ; trần giảm chỉ xuất hiện với %. Mã bắt buộc trước khi lưu, tự đặt như BEAUTY01, SALE10, WELCOME (1–255 ký tự, chuẩn hóa hoa, kiểm tra trùng), hoặc bấm **Tạo mã tự động** để cấp VC01…. Không còn mô tả, tổng lượt chương trình hay trạng thái voucher riêng trong form này. Chương trình và mã được lưu nguyên tử; chi tiết tương thích dữ liệu cũ tại [voucher-program-form.md](docs/handoff/voucher-program-form.md). Giá trên danh sách/chi tiết sản phẩm, giỏ hàng và checkout do backend tính. Giỏ hàng hỗ trợ áp dụng/xóa/đổi voucher và hiển thị đủ sáu khoản tiền. Thứ tự: ưu đãi sản phẩm tốt nhất mỗi dòng → ưu đãi hóa đơn tốt nhất → một voucher → phí giao hàng.

Cấu trúc khuyến mãi và toàn bộ hệ thống nằm trong `database/schema.sql`. Từ 18/10/2026 chỉ giữ file SQL này; các migration/seed cũ đã được gộp hoặc gỡ theo yêu cầu. Cài mới bằng `pnpm db:init`; không nhập đè database đang có dữ liệu. Xem [báo cáo triển khai và API](docs/handoff/promotion-checkout.md).

## Chạy hằng ngày trên máy hiện tại (Windows)

### Chạy web quản trị và backend

Mở Docker Desktop, chờ Linux Engine sẵn sàng, rồi mở PowerShell:

```powershell
cd "C:\Users\anhxu\OneDrive\Desktop\halora-system"
docker compose up -d --wait
```

Mở [web quản trị](http://localhost:8081) và đăng nhập bằng tài khoản đã tạo. Database chạy trong Docker; không cần mở PostgreSQL trên Windows. Các lần chạy sau không cần cài lại dependency hoặc chạy bootstrap.

Khi có sửa code và muốn cập nhật bản Docker, chạy:

```powershell
docker compose up --build -d --wait
```

Sau khi cập nhật giao diện, nhấn **Ctrl + F5** trên trình duyệt. Có thể kiểm tra dịch vụ bằng `docker compose ps -a`; `migrate` kết thúc với mã 0 là bình thường.

### Chạy web khách hàng

Sau khi Docker Engine sẵn sàng, tại thư mục project:

```powershell
docker compose up --build -d --wait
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
docker compose up --build -d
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

## Database trống sau dọn dữ liệu Docker

Theo yêu cầu ngày 18/10/2026, database Halora, ảnh tải lên và email Mailpit đã được dọn. Sau khi dọn, đã tạo lại riêng tài khoản `admin` theo yêu cầu bổ sung; thông tin nằm trong `.local/bootstrap-admin.env`. Không nạp lại dữ liệu nghiệp vụ. Cấu trúc, quyền/vai trò hệ thống và bộ đếm mã từ 0 được giữ trong một file `database/schema.sql`. Bản sao lưu trước dọn nằm ngoài Docker tại `.local/backups`. Xem [bàn giao SQL và kết quả kiểm tra](docs/handoff/database-consolidation.md).

Tài khoản `admin` đã đăng nhập được trên bản Docker hiện tại. Khi cài một database trống khác và cần tạo quản trị lần đầu, chuẩn bị thông tin cục bộ với mật khẩu đáp ứng quy định rồi chạy riêng:

```powershell
pnpm db:bootstrap:docker
```

Thông tin lấy từ `.local/bootstrap-admin.env`; không in mật khẩu ra log. Bộ seed, service/lệnh nạp seed và các tài khoản có sẵn đã được gỡ. Khách hàng có thể tự đăng ký; dữ liệu khác nhập qua API/giao diện.

## Lỗi Bad Gateway khi đăng nhập

Kiểm tra `docker compose ps -a` và `http://localhost:<WEB_PORT>/api/v1/ready` (máy hiện dùng cổng 8081). Readiness phải trả HTTP 200. Healthcheck web kiểm tra cả trang HTML và đường proxy tới API.

Nginx dùng DNS nội bộ Docker và tự cập nhật địa chỉ API khi container được tạo lại; pg pool xử lý kết nối chờ bị đóng khi PostgreSQL khởi động lại. Sau khi lấy bản sửa cấu hình/mã backend, cập nhật bằng `docker compose up --build -d --wait`. Với container web còn dùng cấu hình cũ, `docker compose exec admin nginx -s reload` có thể khôi phục kết nối tạm thời. Không cần đổi mật khẩu hay xóa volume để xử lý lỗi proxy này.

## Docker Desktop chưa chạy trên Windows

Nếu `docker compose` báo `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`, mở Docker Desktop từ **Start Menu** và chờ Linux Engine sẵn sàng. Khi chạy từ Codex trên Windows, dùng Windows Explorer để mở ứng dụng theo ngữ cảnh Windows thông thường:

```powershell
$dockerApp = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'
Start-Process -FilePath "$env:WINDIR\explorer.exe" -ArgumentList ('"' + $dockerApp + '"') -WindowStyle Hidden
# Chờ Docker Desktop báo Engine running, rồi kiểm tra:
docker version
```

Đường dẫn trên dành cho bản Docker cài theo user trên máy hiện tại; bản cài toàn máy thường ở `C:\Program Files\Docker\Docker\Docker Desktop.exe`. Chỉ chạy lại `docker compose up --build -d` khi `docker version` hiển thị cả **Client** và **Server**. Sau đó kiểm tra `docker compose ps -a`; lỗi thiếu pipe không cần reset database hoặc xóa volume.

Lỗi đã xử lý trên máy này ngày 17/10/2026: backend dừng ở `sailor-ingest.sock` với thông báo `The file cannot be accessed by the system`, còn tiến trình cũ khiến lần mở tiếp theo chỉ gửi lệnh cho backend đang kẹt. Đóng các tiến trình Docker Desktop/backend cũ rồi mở lại qua Explorer đã khôi phục Engine; không sửa socket, WSL registration hoặc file VHDX. Có [báo cáo cùng hiện tượng khi khởi chạy từ Codex](https://github.com/openai/codex/issues/52698); đây là workaround đã kiểm tra tại máy, không phải yêu cầu cài lại Docker.

## Phát triển

### Chạy trực tiếp trên Windows, không dùng Docker

Project giữ pnpm workspace và lockfile; có thể dùng `npm run dev` làm lệnh khởi động. Cần Node.js 24, pnpm theo phiên bản trong `package.json`, PostgreSQL 18 và SMTP thật để gửi email đặt lại mật khẩu. Không dùng `npm install` hoặc tạo thêm `package-lock.json`; cài dependency bằng `pnpm install --frozen-lockfile`.

1. Tạo database và tài khoản PostgreSQL riêng bằng pgAdmin hoặc psql. Không dùng tài khoản PostgreSQL quản trị cho API. Máy bàn giao đã có dịch vụ PostgreSQL 18 ở cổng 5432; đây là instance khác với database trong Docker.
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

Các ô ghi **Tùy chọn** trên web quản trị được phép bỏ trống cả khi tạo và khi sửa. Xóa nội dung rồi lưu sẽ xóa giá trị tùy chọn tương ứng; giới hạn bằng `0` khác với để trống. Các trường bắt buộc vẫn phải nhập theo nhãn trên form. Phạm vi rà soát từng form, quy tắc tiền/ảnh và cách gửi dữ liệu: [kiểm tra form quản trị](docs/handoff/admin-form-validation.md).

## Database: một file SQL

ERD đầy đủ để dán trực tiếp vào Mermaid: [halora-erd.mmd](docs/architecture/halora-erd.mmd), gồm 45 bảng, 420 cột và 74 khóa ngoại từ schema hiện tại.

`database/schema.sql` là nguồn duy nhất cho toàn bộ bảng, domain, khóa ngoại, chỉ mục, hàm, trigger, view API, quyền/vai trò cố định và bộ đếm mã từ 0. Không chứa tài khoản, mật khẩu hoặc dữ liệu nghiệp vụ.

```powershell
pnpm db:init
# Bí danh cũ vẫn được hỗ trợ:
pnpm db:migrate
```

Lệnh cài file trong một transaction và khóa advisory để hai tiến trình không khởi tạo trùng. Bảng `pgmigrations` giữ một dòng `schema.sql:<SHA-256>`; chạy lại cùng nguồn không sửa dữ liệu. Nếu nguồn đổi hoặc database còn baseline migration cũ, lệnh dừng với lỗi, không tự reset hay áp lại DDL. Việc đổi cấu trúc database đang sử dụng phải được sao lưu và có quy trình chuyển đổi riêng được duyệt; không có cơ chế nâng cấp tự động từ baseline cũ.

Có thể cài trực tiếp vào **database trống** bằng `psql --single-transaction --set ON_ERROR_STOP=1 --file database/schema.sql` với kết nối qua biến môi trường PostgreSQL. Lần `db:init` sau import ghi checksum cho baseline. Tạo admin bằng lệnh bootstrap riêng.

Để bật mã voucher tự đặt trên database đã cài, sau sao lưu và đối chiếu baseline chạy riêng `pnpm db:upgrade-voucher-codes`; không chạy lại toàn bộ SQL. Lệnh chuyển đổi check/hàm bộ đếm trong transaction, giữ dữ liệu cũ và cập nhật SHA-256; không tự chạy khi khởi động. Cách chạy trong Docker và xử lý baseline đã xuất lại nằm trong [bàn giao form voucher](docs/handoff/voucher-program-form.md#database-đã-cài).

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

Chrome cần cài trên máy; Linux CI dùng Playwright Chromium. Kiểm thử bao gồm bootstrap, cookie refresh/replay, quyền và sở hữu, SMTP reset một lần, tính tiền, voucher/SKU cuối đồng thời, snapshot lịch sử, nhập/xuất/hủy lặp, thanh toán/hoàn tiền, hóa đơn, báo cáo, PDF/XLSX, upload và web gọi API thật. Kết quả thực tế ghi tại [verification.md](docs/handoff/verification.md).
