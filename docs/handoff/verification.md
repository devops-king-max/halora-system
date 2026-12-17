# Kết quả kiểm chứng bàn giao — 15/10/2026

## Sửa Origin đăng nhập Docker — 22/10/2026

- Tái hiện CUSTOMER cookie refresh qua `http://localhost:8082` trả 403 `FORBIDDEN`, thông báo «Nguồn yêu cầu không được phép». API runtime còn `STOREFRONT_ORIGIN=http://localhost:5174`, danh sách `CORS_ORIGINS` cũ thiếu cổng 8082.
- Cập nhật riêng `.env` cục bộ: origin storefront Docker là `http://localhost:8082`; giữ danh sách tin cậy hiện có và bổ sung localhost/127.0.0.1 cho các cổng web cục bộ 5173, 5174, 8080, 8081, 8082. `.env` vẫn được Git bỏ qua. `docker compose config --quiet` đạt; tạo lại riêng API bằng `docker compose up -d --no-deps --wait api` thành công.
- HTTP thật qua Nginx: CUSTOMER refresh cổng 8082 và STAFF refresh cổng 8081 với cả localhost/127.0.0.1 đều qua kiểm tra Origin, trả 401 `UNAUTHENTICATED` do không gửi cookie; CORS trả đúng origin tương ứng. CUSTOMER login bằng định danh UUID không tồn tại trả 401 «Thông tin đăng nhập không đúng», xác nhận đã tới bước kiểm tra thông tin đăng nhập. Origin lạ và Fetch Metadata cross-site vẫn bị chặn 403. Readiness của cả hai web trả 200; admin, storefront, API, PostgreSQL và Mailpit đều running/healthy sau cập nhật.
- Không tạo tài khoản/dữ liệu kiểm thử, không chạy bootstrap/migration, không sửa schema/volume hoặc mật khẩu. Chưa kiểm tra đăng nhập thành công bằng tài khoản thật trên trình duyệt vì không sử dụng thông tin đăng nhập của người dùng. Không chạy lại build/typecheck/bộ tích hợp vì thay đổi chỉ gồm cấu hình runtime và tài liệu; `git diff --check` đạt.

## README theo cấu trúc SRS — 21/10/2026

- Viết lại [README](../../README.md) với phạm vi, tác nhân, kiến trúc theo mã nguồn, giao tiếp, 12 nhóm chức năng, quy tắc nghiệp vụ, dữ liệu, yêu cầu phi chức năng, luồng trạng thái và tiêu chí nghiệm thu. Có 41 FR, 18 BR, 8 DR, 14 NFR, 5 UI và 15 AC; toàn bộ 41 FR được dẫn trong ma trận nghiệm thu.
- Bổ sung [system.md](../architecture/system.md), liên kết từ tài liệu backend và tách hướng dẫn cài/chạy/backup/xử lý lỗi cũ sang [operations.md](operations.md). Các ví dụ cổng/máy bàn giao và thông tin lịch sử được phân biệt với cấu hình mặc định, không xác nhận runtime hiện tại.
- Đối chiếu tĩnh với workspace, AppModule, ApiController, Database, service đơn hàng/kho/chứng từ/báo cáo/file, OpenAPI, schema và Compose. Kiểm tra tài liệu bằng Node: 58 liên kết nội bộ ở README/system/backend/operations tồn tại, anchor mục lục hợp lệ, code fence cân bằng, mã yêu cầu không trùng/thiếu và đủ truy vết FR. `git diff --check` đạt.
- Thay đổi chỉ là Markdown. Không chạy lại build/typecheck/kiểm thử nghiệp vụ, không kết nối hoặc thay dữ liệu, không chạy bootstrap/migration và không khởi động/dừng Docker. Trạng thái Docker/runtime không được kiểm tra trong lượt này; chưa xác minh hiển thị Mermaid bằng trình duyệt. Các chỉ tiêu hiệu năng, SLA và RPO/RTO chưa chốt được ghi rõ trong SRS.

## Lệnh dev trên host — 17/10/2026

- Thêm `npm run dev`: build API client rồi chạy API, admin và storefront đồng thời qua pnpm workspace. README bổ sung cấu hình PostgreSQL 18 trên Windows, DATABASE_URL, SMTP, bootstrap/migration riêng và giới hạn dữ liệu/ảnh Docker; kiến trúc đã đồng bộ.
- Chạy thật `npm run dev` thành công: HTML admin cổng 5173, storefront cổng 5174 và API `/api/v1/health` cổng 3000 đều trả HTTP 200. Đã dừng phiên kiểm tra bằng Ctrl+C. npm hiện cảnh báo không nhận cấu hình pnpm `enable-pre-post-scripts` trong `.npmrc`; lệnh vẫn chạy thành công.
- Theo yêu cầu chỉ thêm lệnh và hướng dẫn: không sửa `.env`, chuyển dữ liệu/ảnh, chạy migration/bootstrap hay thay đổi trạng thái Docker. Kiểm tra này xác nhận khởi động tiến trình, không xác nhận database readiness hoặc luồng nghiệp vụ của cấu hình PostgreSQL host. Không chạy lại bộ integration vì thay đổi chỉ là lệnh dev và tài liệu; Android/APK không còn thuộc workspace.

## Gỡ cấu hình và công cụ mobile — 17/10/2026

- Gỡ COPY mobile khỏi ba Dockerfile, ba script Android, các lệnh pnpm mobile/Android và bước Expo export trong CI. Workspace chỉ còn API, admin, storefront và API client; chuyển nodeLinker sang isolated, khai báo trực tiếp express cho API và kiểu Node cho hai web. Đã tái tạo lockfile và cài dependencies: không còn importer mobile hoặc package Expo/React Native/Metro. Cập nhật ignore, README, kiến trúc và tài liệu bàn giao; giữ các mục kiểm chứng cũ làm lịch sử.
- `pnpm build`, `pnpm typecheck`, Compose production/development `config --quiet` và `git diff --check` đạt. Cả ba image API/admin/storefront build thành công bằng frozen lockfile mới. Admin còn cảnh báo chunk lớn như trước.
- Kiểm thử lại trên PostgreSQL 18 ICU tách biệt với Chrome thật: 5 suite đạt, 32 test đạt, 1 test Mailpit riêng bỏ qua. SMTP loopback và luồng forgot/reset trên trình duyệt vẫn được kiểm tra. Các database UUID đã xóa; cluster loopback tạm đã dừng và xóa sau khi xác nhận không còn database kiểm thử.
- Backup trước cập nhật: `.local/backups/halora-2026-10-17T15-18-44.738Z-262b4508.dump`. `docker compose up -d --wait --wait-timeout 180` đạt: db/api/admin/storefront/mailpit healthy, migrate exit 0. Trang HTML và `/api/v1/ready` của cả cổng 8081/8082 trả HTTP 200.
- Số dòng và hash toàn bộ bản ghi của 15 bảng nghiệp vụ trước/sau triển khai khớp hoàn toàn; bằng chứng `.local/workspace-cleanup-{before,after}.txt`. Không nạp seed, không reset database/volume. Không build/export APK; SDK/JDK/máy ảo hệ thống không thuộc phạm vi dọn repository. CUSTOMER transport TOKEN tiếp tục tương thích theo hợp đồng hiện có; không thu hồi phiên trong lượt này.

## Icon giỏ hàng khách hàng — 17/10/2026

- Thay chữ Giỏ hàng trên header bằng SVG cart; giữ aria-label tiếng Việt, tooltip, badge số lượng và đường dẫn /cart. Vùng bấm tối thiểu 44px, bố cục desktop/mobile giữ vừa màn hình.
- Build storefront và image Docker đạt; đã cập nhật riêng container storefront, healthy. Chrome thật xác nhận không còn chữ hiển thị trên liên kết, có SVG, nhãn truy cập đúng, không tràn ngang ở 390px và bấm chuyển vào luồng giỏ/đăng nhập. Không sửa dữ liệu hoặc build Android. Ảnh cục bộ: `.local/storefront-cart-icon-{desktop,mobile}.png`.

## Khôi phục Docker Desktop và chạy web khách hàng — 17/10/2026, 21:54

- Log backend chỉ ra lỗi mở/rename `%LOCALAPPDATA%/Docker/run/sailor-ingest.sock` với Windows error 1920; các lần mở tiếp theo chỉ gửi lệnh tới backend cũ. WSL distro docker-desktop ban đầu Stopped. Đã đóng đúng các tiến trình Docker Desktop/backend bị kẹt và khởi chạy file exe qua Windows Explorer; parent process của lượt khởi động mới được xác nhận là explorer.exe. Engine phục hồi, WSL Running, Docker Desktop 4.89.0 / Engine 29.7.2. Không xóa/đổi tên socket, không sửa settings, không unregister WSL, không reset hoặc xóa volume/VHDX. README đã ghi cách mở qua Explorer thay vì khởi chạy trực tiếp từ shell Codex; [báo cáo cùng hiện tượng](https://github.com/openai/codex/issues/52698) là nguồn tham khảo, kết quả phục hồi được kiểm tra trực tiếp tại máy.
- Đã backup database trước cập nhật tại `.local/backups/halora-2026-10-17T14-49-37.953Z-0502aea5.dump`. Không nạp seed hoặc bootstrap lại. Số dòng và hash toàn bộ bản ghi của 15 bảng accounts/customers/addresses/products/SKU/orders/order_items/order_discounts/voucher_redemptions/stock_movements/inventory_balances/invoices/invoice_items/payments/refunds trước/sau triển khai khớp hoàn toàn; bằng chứng `.local/storefront-deploy-{before,after}.txt`.
- `docker compose up --build -d --wait --wait-timeout 180` thành công: image API, admin và storefront build thật; db/api/admin/storefront/mailpit đều healthy, migrate exit 0. Lịch sử vẫn đủ 8 migration. Không chạy Android export/APK; sáu thư mục build/cache đã dọn vẫn không tồn tại.
- Web khách hàng `http://localhost:8082` và web quản trị `http://localhost:8081` đều readiness 200. Chrome thật đọc danh mục/sản phẩm hiện có qua API, mở chi tiết, kiểm tra giao diện 390px không tràn ngang và giỏ hàng khách chưa login chuyển tới trang đăng nhập. Không đăng ký tài khoản mới, sửa hồ sơ, tạo/hủy đơn hay đổi dữ liệu vận hành để kiểm thử deployment. Cookie refresh của guest trả 401 theo hợp đồng mới, không còn lỗi schema của phiên bản cũ.
- Nginx của cả admin/storefront qua `nginx -t`; route reset mật khẩu trả HTML 200 và Referrer-Policy no-referrer; marker không bí mật dùng kiểm tra URL không xuất hiện trong access log. Ảnh chụp thật: `.local/storefront-docker-desktop.png`, `.local/storefront-docker-mobile.png`. Kiểm chứng HTTPS/Safari chưa thực hiện; các giới hạn không chạy Docker ở mục chuyển đổi bên dưới là trạng thái của lượt trước, đã được cập nhật bởi mục này.

## Chuyển khách hàng sang web — 17/10/2026

- Đã triển khai `frontend/storefront`, website responsive tiếng Việt với đầy đủ các luồng đang có trên app: trang chủ, loại sản phẩm/thương hiệu, tìm/lọc/sắp xếp/phân trang, sản phẩm/ảnh/SKU, đăng ký/login/forgot/reset, hồ sơ/mật khẩu, địa chỉ CRUD/mặc định, giỏ/chọn từng món/số lượng/xóa, voucher/quote/đặt COD và chuyển khoản, lịch sử/chi tiết/hủy đơn chờ, thanh toán/hoàn tiền và lịch sử trạng thái.
- CUSTOMER web dùng cookie HttpOnly riêng, transport COOKIE trên endpoint hiện có; giữ TOKEN cho mã nguồn native cũ. OpenAPI, API client, backend, mapping và tài liệu đã đồng bộ. Cookie được điều phối nhiều tab bằng Web Locks; không lưu token/dữ liệu nghiệp vụ trong trình duyệt. Marker của lần đặt chưa rõ kết quả không chứa payload hoặc token.
- `pnpm build` đạt cho API client, API, admin và storefront; build API/storefront được cập nhật lại sau sửa cuối. `pnpm typecheck` toàn workspace đạt. Compose production và development đều qua `config --quiet`; `git diff --check` đạt. Build admin còn cảnh báo kích thước chunk lớn như trước.
- Bộ kiểm thử đầy đủ đạt 5 suite, 32 test; 1 test riêng Mailpit bỏ qua vì dịch vụ không có. Có Chrome thật cho cả admin và storefront, PostgreSQL 18 ICU vi-VN trên cluster loopback tách biệt; tất cả dữ liệu nghiệp vụ kiểm thử nằm trong database `halora_test_<uuid>`, được xóa khi test kết thúc. Cluster C locale ở lần thử đầu không xử lý hoa/thường tiếng Việt đầy đủ; đã chạy lại bằng ICU và đạt, không sửa migration cũ.
- Kiểm thử storefront qua trình duyệt xác nhận: đăng ký/tự login, cookie không lộ refreshToken trong JSON hoặc browser storage, khôi phục đồng thời hai tab, sửa/xóa địa chỉ, thêm giỏ/đổi số lượng, voucher hợp lệ, đổi note làm báo giá cũ mất hiệu lực, đặt chuyển khoản và COD, hủy đơn chờ, sửa hồ sơ rồi F5, đổi mật khẩu/đăng nhập lại, đăng xuất và bảo vệ route. Bổ sung SMTP loopback thật nhận email từ Nodemailer để kiểm tra forgot/reset trên web và chặn dùng lại token; không cần mock API hay dịch vụ gửi mail ngoài máy.
- Đã xem ảnh QA desktop 1440px và điện thoại 390px; kiểm tra không tràn ngang với tên dài. Bằng chứng cục bộ: `.local/storefront-{desktop,mobile,checkout}-integration.png`. Chưa chạy Safari hoặc thiết bị vật lý; Chrome là trình duyệt nghiệm thu trong lượt này.
- Đã xóa sáu thư mục đầu ra/cache Android: `.local/android`, `.local/mobile-export`, `.local/mobile-embed`, `apps/mobile/android/app/build`, `apps/mobile/android/build`, `apps/mobile/android/.gradle`. Kiểm kê trước xóa: 850 file, 398.256.246 byte (~379,8 MiB logic). Cả sáu đường dẫn không còn; quét ngoài dependencies không còn APK/AAB/IPA/Hermes/bundle app. Không build/export/cài lại Android; mã nguồn native, SDK/JDK/máy ảo, backup, upload và dữ liệu vận hành được giữ.
- Các database kiểm thử đã được xác nhận còn 0, hai cluster PostgreSQL tạm đã dừng/xóa sau kiểm chứng. Server Vite QA đã dừng; không giữ server dùng dữ liệu thử. Nginx bổ sung no-referrer và tắt access log riêng route reset để tránh ghi token trên URL; chưa kiểm tra runtime Nginx vì Docker Engine chưa sẵn sàng.
- Docker Desktop đã được yêu cầu khởi động nhưng Linux Engine vẫn không có pipe kết nối trong lượt này. Chưa build image/chạy container storefront hoặc nghiệm thu HTTPS; không reset database/volume và không tự nạp seed. Khi Engine sẵn sàng, dùng `docker compose up --build -d --wait`; khách hàng ở `http://localhost:8082`, development `pnpm dev:storefront` ở 5174. Những kết quả Docker/APK ở các mục cũ bên dưới là lịch sử, không mô tả runtime hiện tại.

## Mỗi chương trình khuyến mãi một loại — 17/10/2026

- Theo lựa chọn của người dùng: mỗi chương trình có đúng một type PRODUCT/ORDER/VOUCHER; đơn vẫn kết hợp các chương trình khác nhau. Form tạo bắt buộc chọn loại, danh sách có cột/bộ lọc loại, chi tiết chỉ tải phần điều kiện tương ứng. API, OpenAPI, shared client và khóa ngoại PostgreSQL đồng bộ.
- Kiểm chứng 29 trường hợp trong 4 suite với database UUID riêng, Chrome và Mailpit thật: lượt toàn bộ có 28 test đạt; test migration được chạy lại riêng và đạt sau khi sửa kỳ vọng SQLSTATE của ON UPDATE RESTRICT thành 23001. Bao gồm chặn điều kiện sai loại, cấm đổi loại khi có điều kiện/đã dùng, cạnh tranh đổi loại/thêm điều kiện, giữ kết hợp các chương trình và chuyển dữ liệu nhiều loại cũ mà không đổi giao dịch. Database thử được dọn sau kiểm tra.
- Typecheck workspace đạt; image API/admin build thành công. `db:verify-schema` thành công với đủ 8 migration; tái tạo từ điển từ schema thực (43 bảng, 17 view). `docker compose config --quiet` đạt.
- Đã backup trước khi nâng cấp vào `.local/backups/halora-2026-10-17T12-11-06.397Z-3d4aa0d5.dump`. Migration 008 đã chạy thật trên Docker: KM01 PRODUCT, KM02 bản nháp PRODUCT, KM03 ORDER, KM04 VOUCHER. VC01 giữ mã/UUID; lượt HELD=1, USED=3, RELEASED=2. Không nạp lại seed.
- Đối chiếu số dòng và hash toàn bộ bản ghi trước/sau migration: orders, order_items, order_discounts, voucher_redemptions, promotion_usage, stock_movements, inventory_balances, invoices, invoice_items giữ nguyên. Không có điều kiện thuộc sai loại chương trình.
- `db`, `api`, `admin`, `mailpit` healthy; `migrate` exit 0; ready qua Nginx trả 200. PostgreSQL trở lại mạng nội bộ Compose, web tại http://localhost:8081. Chrome đăng nhập thật, mở từng KM01/KM03/KM04, xác nhận chỉ một phần cấu hình đúng loại, VC01 còn nguyên; form tạo có đủ ba lựa chọn độc lập, không có exception. Ảnh cục bộ `.local/promotion-type-{product,order,voucher,create}-runtime.png`.
- Không build/cài lại APK trong thay đổi này: API báo giá và luồng khách hàng giữ nguyên; APK đã cài ở lượt nghiệm thu Android bên dưới tiếp tục dùng backend mới.

## Khởi động máy ảo Android — 17/10/2026

Máy ảo API 37 xuất hiện ở adb dưới trạng thái offline trong các lượt mở từ IDE. Quan sát thực tế: IDE đang index monorepo, chiếm khoảng 2.3 GB RAM và nhiều CPU; system image yêu cầu 4 GB RAM dù cấu hình AVD đặt 2 GB. Tại một lượt kiểm tra trước đó host chỉ còn khoảng 450 MB RAM. Đây là các yếu tố gây áp lực tài nguyên; chưa xác định một nguyên nhân duy nhất cho mọi lần offline.

Đã đóng IDE theo yêu cầu đóng cửa sổ thông thường, mở riêng máy ảo với `-no-snapshot-load -cores 2 -feature -Vulkan`. Host còn khoảng 2.27 GB RAM trống trong lúc khởi động. Emulator log báo **Boot completed in 99580 ms**; adb trả trạng thái **device**, `sys.boot_completed=1`, boot animation `stopped`. Máy ảo đang mở riêng để người dùng tiếp tục chạy Expo. Không wipe data hoặc xóa AVD, không đổi mã nguồn ứng dụng, không build APK hay xác nhận Halora đã chạy trên thiết bị trong lượt này. Hướng dẫn khởi động riêng được ghi trong README và tài liệu kiến trúc.

## Chuyển công cụ Android sang ổ D — 17/10/2026

Theo yêu cầu người dùng, đã chuyển Android Studio (3.339 GB), SDK (4.262 GB), AVD (0.500 GB) và file cài đặt trong Downloads (1.408 GB) sang `D:\Android`, tổng khoảng 9.51 GB. Android Studio/SDK/AVD giữ vị trí cũ trên ổ C bằng NTFS junction. Sao chép và đối chiếu SHA256 đầy đủ trước khi chuyển đường dẫn và xóa bản gốc; phiên bị ngắt đã được tiếp tục từ bản sao, có receipt/log riêng trong `.local/android-relocation`. Không chuyển database hoặc volume Docker.

Kiểm tra thực tế: adb 37.0.1 chạy được từ cả đường dẫn cũ và mới; emulator nhận `Medium_Phone_API_37.0`; accel-check báo WHPX installed and usable. Windows báo khoảng 31.13 GB còn trống qua chính đường dẫn AVD cũ, xác nhận dữ liệu máy ảo được tạo trên ổ D. Ổ C còn khoảng 16.2 GB tại thời điểm kiểm tra. Đã yêu cầu mở lại Android Studio từ ổ D với project Halora. README và tài liệu kiến trúc đã cập nhật vị trí công cụ.

Lượt này chỉ kiểm chứng di chuyển công cụ, chưa boot máy ảo hoặc chạy app/đóng gói lại Android bundle/APK. Docker Engine hiện chưa kết nối được (thiếu pipe dockerDesktopLinuxEngine); không khởi động hoặc thay đổi container trong lượt chuyển file. Cần mở Docker Desktop trước khi chạy backend cho app. Không chạy lại test ứng dụng vì không thay đổi mã nguồn ứng dụng.

## Ảnh đại diện sản phẩm và thương hiệu — 16/10/2026

Thêm tải ảnh ngay tại bảng và form tạo/sửa sản phẩm, thương hiệu. Dùng upload thật qua API client, xem trước và lưu theo mediaId/version; PNG/JPEG/WebP tối đa 8 MB. Migration 006 thêm liên kết media, view quản trị và ảnh đại diện public; đã xuất lại schema từ database sạch sau đủ 6 migration. File ảnh tiếp tục dùng volume uploads. App chi tiết sản phẩm ưu tiên ảnh đại diện; giỏ hàng/báo giá ưu tiên ảnh riêng biến thể rồi ảnh đại diện. Không đổi snapshot giao dịch cũ hoặc thêm ảnh vào dữ liệu ứng dụng.

Build API/client/admin, typecheck toàn workspace và đối chiếu schema thành công. **3 suite, 26/26 test passed**, chạy PostgreSQL 18, Mailpit và Chrome thật trên database riêng. Kiểm tra upload PNG, lưu ảnh sản phẩm/thương hiệu, public URL đọc được, MIME đúng, chống version cũ, media không tồn tại, truy cập khách hàng và URL giả. Chrome chọn file, lưu, kiểm tra ảnh giải mã và reload giữ ảnh cho cả hai bảng; ảnh kiểm chứng tại `.local/products-thumbnail-integration.png`, `.local/brands-thumbnail-integration.png`. Database test và file upload thử đã dọn; database sót từ lượt kiểm thử bị ngắt cũng đã xác minh tên/nội dung/không kết nối trước khi xóa.

Backup trước triển khai: `.local/backups/halora-2026-10-16T16-50-31.284Z-c7096ec4.dump`. Không build lại Android bundle/APK hoặc chạy thiết bị trong lượt này; phần app được typecheck.

Đã build và triển khai image API/web, áp dụng migration 006 trên Docker. db/api/admin/mailpit healthy, migrate Exited (0). Kiểm tra SQL xác nhận đủ 6 migration và vẫn có 13 tài khoản, 12 sản phẩm, 3 thương hiệu, 6 đơn; không còn database test. Chrome kiểm tra cả hai cửa sổ upload trên bản Docker tại cổng 8081, kiểm tra 16 trang quản trị và Swagger không có exception hoặc response API lỗi. Lượt kiểm tra Docker chỉ đọc dữ liệu/mở form; không thêm ảnh kiểm thử vào database ứng dụng. README, OpenAPI, API client và mapping đã đồng bộ.

## Bỏ nhãn dữ liệu trên toàn hệ thống — 16/10/2026

Theo yêu cầu người dùng, migration `005_clean_display_labels.sql` bỏ `(mẫu)`, `[Mẫu]`, chữ mẫu và hậu tố Demo khỏi các trường hiển thị trên mọi bảng nghiệp vụ: loại sản phẩm, thương hiệu, sản phẩm, nhân viên, khách hàng, nhà cung cấp, khuyến mãi, địa chỉ, mô tả/ghi chú, tên snapshot và lịch sử chứng từ. Các trường tên/ghi chú trong response idempotency cũng được làm sạch; không đổi fingerprint, username/email, mật khẩu, mã, số tiền hoặc tồn kho. File seed tạo nội dung sạch ngay từ đầu; marker seed giữ nguyên.

Đã backup trước thay đổi tại `.local/backups/halora-2026-10-16T16-34-08.321Z-a746b654.dump`. Thử migration trên database riêng phục hồi từ backup xác nhận thông tin tài khoản, UUID, tiền và tồn kho không đổi. Suite seed **4/4 test passed**, gồm ca dữ liệu cũ ở nhiều bảng và JSON cache, uppercase MẪU, bảo toàn email/credentials/tiền/số dư; database thử được xóa. Xuất lại schema sạch và `db:verify-schema` thành công với đủ 5 migration. Không chạy lại toàn bộ suite hoặc Android trong lượt sửa này.

Đã build image API và áp dụng migration vào database Docker thật. Kiểm tra toàn bộ cột nội dung hiển thị không còn nhãn, ledger không có chênh lệch và không còn database test. Chrome kiểm tra 12 trang nghiệp vụ không còn chữ mẫu và không có API lỗi; ảnh `.local/categories-clean.png`. Các service db/api/admin/mailpit healthy, migrate Exited (0). README và hướng dẫn kiến trúc đã cập nhật.

## Mã nghiệp vụ và vai trò cố định — 16/10/2026

- Thêm migration 003 cho TK/NV/KH/LSP/TH/SP/SKU/NCC/KM/VC/DH/HD/PN/DC: số thứ tự tối thiểu 2 chữ số, bộ đếm từng loại trong transaction; check format và trigger theo dõi mã được nhập hợp lệ. Mã có DEMO và mã cũ đã chuyển, snapshot SKU/mã đơn/voucher đồng bộ. UUID liên kết giữ nguyên. Seed SQL dùng mã mới, marker import cũ giữ nguyên để tránh tạo trùng hoặc đặt lại mật khẩu.
- Migration 004 quy định bộ quyền cố định của các vai trò. Bỏ PATCH quyền vai trò và permission `roles.update`; thay bằng PUT `/admin/accounts/{id}/roles`. Customer giữ vai trò khách hàng; chỉ ADMIN gán vai trò STAFF, kiểm tra version, thu hồi phiên và chặn bỏ admin cuối. Endpoint gán vai trò qua employee vẫn được hỗ trợ.
- OpenAPI/client/types đồng bộ: Account có code/roleIds, Principal có accountCode, SKU/voucher có thể bỏ trống để cấp mã. Trang Phân quyền/Tài khoản hiển thị TK01 và gán vai trò bằng checkbox, không chỉnh permission. Hồ sơ dùng mã tài khoản. Các form sản phẩm/biến thể liên quan nhập bằng bộ chọn mã SP/SKU từ API thay vì nhập UUID; bỏ UUID ở các khu vực hiển thị kỹ thuật đã sửa.
- Build API/client/admin, typecheck workspace, cấu hình Compose và đối chiếu schema thành công. `schema.sql` xuất lại từ database sạch sau đủ 4 migration, gồm bộ đếm hệ thống và baseline migration, không chứa tài khoản hay dữ liệu nghiệp vụ.
- **3 suite, 25/25 test passed** trên PostgreSQL thật/Mailpit/Chrome. Ca mới kiểm tra gán vai trò qua tài khoản, 403 vượt quyền/CUSTOMER, 409 version/admin cuối, thu hồi phiên, không còn API chỉnh quyền và giữ nguyên ma trận quyền. Cấp đồng thời 110 mã không trùng, giữ đủ số 100/110. Chrome lưu vai trò ở database kiểm thử rồi reload xác nhận và kiểm tra không còn nút lưu permission.
- Đã phục hồi backup vào database ngẫu nhiên riêng, chạy hai migration và so sánh UUID, mật khẩu, tiền đơn/chứng từ và tồn kho trước/sau: không đổi. Đã dọn database phục hồi thử. Backup trước triển khai thực tế: `.local/backups/halora-2026-10-16T16-24-29.511Z-c944dbaf.dump`.
- Đã build/deploy API và web Docker, áp dụng migration thật: KM01/KM02, PN01–PN04, TK01 là admin cũ. Kiểm tra ledger không có chênh lệch; mật khẩu vẫn `123456`. API đăng nhập đủ 13 tài khoản và quote đơn mẫu khớp tiền. Chrome mở 16 trang và Swagger thành công; trang Phân quyền hiển thị đúng vai trò, 4 lựa chọn vai trò nhân viên, customer không có nút gán; lượt kiểm tra Docker không đổi vai trò thật. Ảnh: `.local/role-assignment-integration.png`, `.local/role-assignment-docker.png`.
- `db`, `api`, `admin`, `mailpit` healthy, `migrate` Exited (0). Database ngẫu nhiên còn lại từ lượt Jest bị ngắt khi phát hiện lỗi khởi động đã được xác minh tên/nội dung/kết nối rồi xóa đúng database đó. Không reset hoặc xóa volume. Chưa build lại Android bundle/APK hoặc chạy thiết bị Android trong lượt sửa này; typecheck app thành công.

## Bộ dữ liệu mẫu theo yêu cầu — 16/10/2026

Đã thêm `database/seed-demo.sql`, service Compose `seed-demo` trong profile `tools` và lệnh `pnpm db:seed:demo:docker`. Schema hiện có chỉ bổ sung chú thích dẫn tới file mẫu; migration và validation mật khẩu mới giữ nguyên. README có lệnh import, bảng tài khoản và mô tả dữ liệu. AGENTS ghi ngoại lệ do người dùng yêu cầu trực tiếp.

- Docker Desktop ban đầu không khởi động do socket IPC cũ trong `Docker/run` và `docker-secrets-engine`; đã giữ lại các thư mục socket bằng đổi tên và tạo lại thư mục IPC. Không reset Docker hoặc xóa volume. Linux Engine hoạt động lại.
- Kiểm tra Compose bản build/development, build và typecheck API thành công. **3 suite, 23/23 test passed**, chạy PostgreSQL 18 thật, Mailpit và Chrome. Suite seed dùng database ngẫu nhiên riêng, kiểm tra số tài khoản/vai trò, đăng nhập đủ 13 tài khoản bằng `123456`, thu hồi phiên admin cũ, bảo toàn validation mật khẩu mới, ownership, tiền đơn/hóa đơn/hoàn tiền, ledger và chạy lại không ghi đè thay đổi/mật khẩu/phiên. Database kiểm thử được xóa khi hoàn tất; đã xác nhận không còn `halora_test_*`.
- Trước import, database ứng dụng có 1 tài khoản, 0 sản phẩm và 0 đơn. Đã backup vào `.local/backups/halora-2026-10-16T15-24-57.611Z-7363355c.dump`, rồi nạp file SQL thành công qua service Docker.
- Database ứng dụng sau import: 13 tài khoản, 10 nhân viên (gồm admin), 3 khách hàng, 6 loại sản phẩm, 3 thương hiệu, 12 sản phẩm, 24 SKU, 3 nhà cung cấp, 4 phiếu nhập, 1 phiếu điều chỉnh, 2 chương trình khuyến mãi, 1 voucher, 6 đơn, 4 thanh toán, 1 hoàn tiền và 1 hóa đơn. ADMIN giữ 1 tài khoản; SALES/WAREHOUSE/ACCOUNTANT mỗi vai trò 3 tài khoản; CUSTOMER có 3 tài khoản qua realm khách hàng.
- Admin giữ username cũ, mật khẩu đổi thành `123456`; `.local/bootstrap-admin.env` đã đồng bộ. Mật khẩu trong database là Argon2id; phiên/reset cũ của admin được thu hồi. Không tạo thêm admin.
- API qua Nginx tại 8081: đăng nhập thật đủ 13 tài khoản, vai trò đúng, khách hàng chỉ thấy 2 đơn của mình. Báo giá trực tiếp cho đơn mẫu chờ xác nhận khớp đủ 6 trường tiền với snapshot SQL. Chrome mở 16 trang quản trị và Swagger, không có exception hoặc response API lỗi sau đăng nhập.
- `db`, `api`, `admin`, `mailpit` healthy, `migrate` Exited (0). Service import đã thoát và được xóa sau khi chạy; không tự import khi Compose khởi động. Ảnh mẫu chưa thêm. Không build lại bundle/APK hoặc chạy thiết bị Android trong lượt này; xác thực CUSTOMER được kiểm tra qua API thật.

## Cập nhật giao diện — 16/10/2026

### Sửa Bad Gateway khi đăng nhập

Nguyên nhân thực tế: Nginx còn trỏ tới IP API cũ `172.19.0.4`, trong khi DNS Docker đã chuyển API sang `172.19.0.3`; backend healthy nhưng đăng nhập qua web trả 502. Nạp lại Nginx khôi phục HTTP 200. Đã sửa upstream dùng DNS Docker với `resolve` và shared zone cho cả API/media; healthcheck web kiểm tra thêm readiness qua proxy. pg pool bổ sung listener thông báo cố định để lỗi kết nối đang chờ khi database khởi động lại không làm chết Node hoặc in đối tượng client nhạy cảm.

Kiểm chứng lượt sửa: API build/typecheck, Compose bản build/development hợp lệ; **20/20 test passed** trên PostgreSQL thật, Mailpit và Chrome, gồm ca ngắt đúng một kết nối pool của database kiểm thử riêng rồi đăng nhập lại. Image API/web đã build và triển khai. Script Docker đã khởi động lại riêng database, xác nhận API không khởi động lại, tạo lại riêng API, đăng nhập thật thành công và kiểm tra số tài khoản/marker volume ảnh không đổi. Kiểm tra DNS riêng giữ IP API cũ bằng container tạm, tạo lại API với IP `172.19.0.4 → 172.19.0.6`: container web giữ nguyên, readiness và đăng nhập/quyền phiên trả thành công; container tạm đã xóa. Chrome kiểm tra lại đăng nhập và trang hồ sơ thật. Không đổi mật khẩu, không reset database hoặc xóa volume; không chạy lại Android bundle/APK trong lượt sửa này.

### Chỉnh sửa hồ sơ cá nhân

Đã bỏ khối danh sách mã quyền khỏi trang hồ sơ web. Mọi tài khoản STAFF/CUSTOMER, gồm ADMIN và nhân viên không có quyền quản lý nhân sự, có thể sửa fullName/email/phone của chính mình qua GET/PATCH `/auth/profile`; web và app dùng cùng API client. Email được đồng bộ với tài khoản, version chống ghi đè; trường ID đích, quyền, vai trò, trạng thái và chức vụ bị từ chối. Không thay cấu trúc database.

Kiểm chứng: build API/client/admin và typecheck toàn workspace thành công; **19/19 test passed** trên PostgreSQL thật, SMTP Mailpit và Chrome. Các ca mới kiểm tra admin, nhân viên không có quyền, khách hàng, sở hữu, email trùng rollback nguyên tử, version cũ, validation và từ chối trường vượt phạm vi. Chrome kiểm tra lưu hồ sơ, tên thanh đầu trang và reload giữ thông tin trên database kiểm thử riêng. Bundle Android mới export thành công; chưa chạy thiết bị/APK. Bản Docker đã cập nhật, Chrome tại 8081 xác nhận form tải đúng dữ liệu quản trị thật và không còn khối mã quyền; lượt kiểm tra bản chạy chỉ đọc dữ liệu cá nhân. Ảnh: `.local/profile-integration.png`, `.local/profile-docker.png`.

### Căn chỉnh thanh đầu trang

Đã sửa khu vực tài khoản ở thanh đầu trang: bỏ kế thừa line-height 64px gây cắt tên, căn giữa avatar/tên/vai trò, thu gọn tên dài và dùng nút mở menu tài khoản. Build web thành công, đã cập nhật container admin và xác nhận healthy. Chrome kiểm tra trực tiếp tại cổng 8081 ở chiều rộng 1366px và 390px (thu gọn sidebar): avatar, tên và vai trò nằm trong header; menu tài khoản mở được trang hồ sơ. Ảnh kiểm chứng cục bộ: `.local/header-desktop.png`, `.local/header-narrow.png`.

## Kiểm tra lại lỗi Docker Desktop — 16/10/2026

- Ban đầu Docker CLI có mặt nhưng Linux Engine chưa chạy; WSL `docker-desktop` ở trạng thái Stopped và CLI báo thiếu pipe `dockerDesktopLinuxEngine`.
- Đã khởi động Docker Desktop; `docker version` hiển thị Client và Server, `docker desktop status` trả running.
- Đã chạy lại build image API/web. Hai lệnh Compose chạy đồng thời gây một lỗi xung đột tên container tạm ở lượt này; lệnh còn lại hoàn tất. Trạng thái cuối: `db`, `api`, `admin`, `mailpit` healthy; `migrate` Exited (0), không còn tiến trình `docker compose up` đang chạy.
- Web `http://localhost:8081/`, Swagger `/api/docs`, liveness `/api/v1/health` và readiness `/api/v1/ready` đều trả HTTP 200 sau khi container API được tạo lại.
- Cấu hình Compose bản build và development đều qua `config --quiet`. Không reset database, không xóa volume, không đổi thông tin quản trị.
- Lượt sửa lỗi này chỉ kiểm tra Docker và HTTP; không chạy lại bộ test ứng dụng, Android bundle hoặc build APK. Giới hạn Android bên dưới vẫn áp dụng.

## Hệ thống đang chạy trên máy

- Web quản trị: http://localhost:8081
- Swagger: http://localhost:8081/api/docs
- API: http://localhost:8081/api/v1; health/readiness trả thành công.
- Mailpit: http://localhost:8025.
- PostgreSQL và thư mục ảnh dùng named volume; database không mở cổng ra host trong bản build.
- `db`, `api`, `admin`, `mailpit` healthy; `migrate` kết thúc mã 0.

Cổng 8080 đang do dự án khác sử dụng nên `.env` cục bộ đặt Halora tại 8081, đồng bộ public/reset URL và CORS. Các container của dự án khác được giữ nguyên. Docker Desktop đã khởi động được sau khi sao lưu các thư mục IPC chứa socket bị kẹt; không sử dụng reset database/xóa volume để khởi động Halora.

Quản trị đầu tiên đã được tạo thật bằng bootstrap, theo yêu cầu thông tin ngẫu nhiên. Username/password/email/họ tên/điện thoại nằm trong `.local/bootstrap-admin.env`, Git và Docker build context bỏ qua. Database ứng dụng có một tài khoản quản trị; chưa có sản phẩm, khách hàng hay đơn hàng. Không đưa dữ liệu kiểm thử vào database ứng dụng.

## Kiểm tra đã chạy thành công

| Kiểm tra | Kết quả thực tế |
|---|---|
| Cài theo lockfile, build API/client/admin | Thành công với Node.js 24 và pnpm 11.25.0 |
| Typecheck toàn workspace, lint TypeScript | Thành công |
| Jest/Supertest | 2 suite, **17 test passed**, không skipped ở lượt nghiệm thu đầy đủ |
| PostgreSQL tích hợp | Chạy cả PostgreSQL 18 cục bộ riêng và PostgreSQL 18 trong Docker; tạo database tên UUID riêng rồi xóa |
| Migration và schema | Cài mới bằng cả hai cách; so sánh bảng/sequence, cột, chỉ mục, FK/check/unique, view, trigger, function, quyền/vai trò và tên migration; import schema rồi migrate không chạy lại migration cũ |
| Database bàn giao | 41 bảng nghiệp vụ/hỗ trợ, 13 view; thêm bảng lịch sử migration |
| Compose bản build và development | `config --quiet` thành công cho cả hai; image đã build thực tế, hai cấu hình đã khởi động healthy |
| Restart giữ dữ liệu | Số tài khoản không đổi, marker trên volume ảnh còn nguyên sau restart database/API/web; marker đã được dọn |
| Backup/restore | `pg_dump -Fc` thật; restore thành công vào database kiểm tra riêng rồi xóa đúng database đó |
| Web development | Chrome đăng nhập qua Vite proxy, đọc dữ liệu API thật, reload khôi phục cookie phiên |
| Web qua Nginx | Chrome đăng nhập quản trị thật, mở 16 trang quản trị và Swagger, không có exception trình duyệt hoặc lỗi API nghiệp vụ |
| Development | Vite 5173 trả HTML, proxy `/api/v1/ready` và API 3000 trả ready; watcher dùng polling để hỗ trợ bind mount Windows |
| Android | Typecheck và `expo export --platform android` thành công; tạo một bundle Hermes khoảng 3,75 MB và tài nguyên đi kèm |

Các bài tích hợp kiểm tra trực tiếp HTTP/SQL: dữ liệu request không hợp lệ; bảo vệ chủ sở hữu; một địa chỉ mặc định khi cập nhật đồng thời; nhập kho một lần; ưu đãi theo từng bước và tiền nguyên; cạnh tranh SKU/lượt voucher cuối; giải phóng voucher khi hủy; chỉ bỏ số lượng đã mua khỏi giỏ; quote thay đổi khi đổi địa chỉ; thu/hoàn không ghi nhận lặp; hóa đơn theo giá gốc; giữ snapshot lịch sử; ledger khớp số dư; phân quyền và thu hồi phiên; bảo vệ quản trị cuối; refresh/replay/CSRF; email reset qua SMTP Mailpit thật, token dùng một lần; upload, PDF và Excel thật.

Kiểm tra đủ handler cho mọi operation OpenAPI chạy khi startup. Điều này không có nghĩa mọi tổ hợp request của mọi endpoint đã được thử trên giao diện. Các thao tác nghiệp vụ được kiểm chứng bằng API tích hợp; lượt Chrome kiểm tra đăng nhập, danh sách/báo cáo và khôi phục phiên.

## Các chỉnh sửa tích hợp đáng chú ý

- Đồng bộ Promise refresh cho cả reload và tự refresh khi 401, tránh dùng cùng refresh token hai lần trong React StrictMode.
- Web gọi API cùng origin qua Vite/Nginx; hỗ trợ cấu hình URL tương đối.
- Giới hạn tần suất xác thực không tính lượt GET đọc Principal, tránh mất phiên khi reload nhiều trang.
- App dùng UUID idempotency ổn định cho cùng lần đặt hàng; báo giá hết hạn/thay đổi phải lấy lại.
- Đồng bộ trạng thái `SHIPPING`, `SUCCEEDED`, `CANCELLED`; tên đăng nhập riêng khi đăng ký; mật khẩu mới 10–128 ký tự.
- Tiền hiển thị/tạm tính bằng số nguyên để không mất độ chính xác ở giá trị lớn; thiếu giá hiển thị dấu gạch.
- Thay những nhãn cũ còn sót bằng thuật ngữ loại sản phẩm; giữ tên technical API/database.

## Giới hạn còn lại

- **Chưa tạo/ký APK và chưa chạy trên thiết bị/emulator Android.** Máy hiện thiếu Android SDK/JDK phù hợp; chưa có tài khoản/project EAS cho build cloud. `eas.json` đã có profile preview APK và production AAB; README ghi cách build và URL API theo môi trường. Bundle Hermes không thay thế nghiệm thu thiết bị.
- Workflow CI đã được thêm tại `.github/workflows/ci.yaml`; chưa chạy trên GitHub trong phiên này. Các lệnh kiểm chứng tương ứng đã chạy cục bộ.
- Vite có cảnh báo chunk JavaScript lớn khoảng 1,64 MB trước gzip; build thành công. Có thể tách tải từng trang khi tối ưu hiệu năng.
- Báo cáo theo bộ lọc sản phẩm trên chứng từ chọn chứng từ có dòng phù hợp và lấy tổng chứng từ; chưa phân bổ doanh thu/giá vốn cho riêng từng dòng. Quy ước được mô tả trong `docs/architecture/backend.md`.

Các tiến trình PostgreSQL/Mailpit native được tạo riêng để kiểm thử đã được dừng sau khi chuyển kiểm chứng sang Docker. Cấu hình test cục bộ dùng cổng development; trước lần chạy lại cần bật DB/Mailpit development theo README. Dữ liệu ứng dụng và volume Docker được giữ lại.

## Khuyến mãi/voucher — cập nhật 17/10/2026

- 27/27 test trong 3 suite đạt với PostgreSQL 18, Chrome thật và Mailpit; database kiểm thử có UUID riêng và đã được dọn.
- Kiểm tra đủ ba kiểu điều kiện, filter thời gian/sản phẩm, minQuantity=0, phần trăm/tiền sai, trần 0/null, giới hạn voucher 0/null, cạnh tranh lượt, idempotency, giữ/dùng/trả lượt, chỉnh mức giảm sau sử dụng nhưng bảo toàn snapshot, cấm xóa cấu hình từng dùng và chương trình kết thúc không bật lại.
- Chrome thực hiện sửa phần trăm và trần bằng 0 trên cả ba tab rồi reload đối chiếu SQL; ảnh `.local/promotion-management-integration.png` chỉ thuộc database thử.
- Migration 007 đã áp dụng trên Docker hiện có. DB/API/admin/Mailpit healthy; `/api/v1/health` trả 200; API quản trị đăng nhập và danh sách điều kiện có code/hasUsage. Giữ 13 tài khoản, 12 sản phẩm, 6 đơn hàng; VC01 có 3 lượt đã dùng và 1 lượt giữ theo chính sách xác nhận mới.
- Schema đã xuất từ database sạch đủ 7 migration và đối chiếu thành công; từ điển dữ liệu được tái tạo (43 bảng nghiệp vụ/hỗ trợ, 17 view; bảng lịch sử migration được công cụ loại riêng).
- Typecheck toàn workspace đạt. APK Android được kiểm chứng riêng; không suy ra trạng thái cài APK từ các kiểm tra web/API này.

## Android APK — nghiệm thu 17/10/2026

- `pnpm android:build:local` thành công: Gradle release hoàn tất 581 task, gồm lintVitalRelease và đóng gói Hermes; không tắt lint. APK tại `.local/android/halora-local-x86_64.apk`, package com.halora.mobile, version 1.0.0, min SDK 24/target 34/compile 35. Đây là bản local cho máy ảo x86_64, ký debug.
- `pnpm android:install:local` đã chạy thật: emulator-5554 online, adb install trả Success, MainActivity mở thành công, nối cổng 8081 qua adb reverse.
- App native tải được loại sản phẩm và sản phẩm thật từ Docker; đã quan sát giỏ hàng và màn thanh toán với địa chỉ khách hàng cùng tổng tiền từ API. Ảnh ghi nhận tại `.local/halora-android-home.png` và `.local/halora-android-current.png`. Số đơn trên database chính vẫn là 6.
- Plugin CNG đồng bộ classpath Kotlin với phiên bản Expo khai báo; XML cấu hình HTTP local có includeSubdomains=false và qua kiểm tra release. Metro xử lý entry Windows và workspace API client; tối đa 2 worker. SDK/JDK17/Gradle cache nằm ở ổ D.
- Khi dùng lại: mở Docker Desktop, tại thư mục gốc chạy `pnpm android:run:local`. Cập nhật app sau thay đổi mã bằng `pnpm android:build:local` rồi `pnpm android:install:local`.


## Khuyến mãi trong quy trình mua hàng — 18/10/2026

- Đã chạy `pnpm build`, `pnpm typecheck`, `git diff --check`, `docker compose config --quiet`.
- PostgreSQL 18/Mailpit riêng ở cổng ngẫu nhiên, API thật, Chrome headless: Jest **6 suite, 43/43 test passed**, không skip. Suite mới kiểm tra tạo đủ ba loại bằng form Admin → catalog → cart/voucher → reload checkout → đặt đơn → tiền database; tổng kiểm chứng 417.000đ.
- Kiểm tra schema bằng hai database sạch: bản xuất UTF-8 và migration đồng nhất, replay không chạy lại migration đã áp dụng. Database tạm và volume kiểm thử đã xóa; không seed database bán hàng.
- Build Admin còn cảnh báo bundle >500 kB. Không có cổng thanh toán ngoài; xác minh COD/chuyển khoản và đối soát thủ công, gồm FAILED/hủy/hoàn lượt.
- Chi tiết thay đổi, giới hạn và nghiệm thu thủ công: [promotion-checkout.md](promotion-checkout.md).


### Bản Docker cục bộ đã cập nhật

Đã tạo backup trước cập nhật tại `.local/backups/halora-2026-10-18T05-42-54.233Z-839d200d.dump` (file cục bộ bị Git/Docker bỏ qua). `docker compose up --build -d --wait` thành công; migrate chạy đúng một migration mới, tên cuối `010_promotion_checkout`, kết thúc mã 0. API/Admin/storefront/db/Mailpit đều healthy. Kiểm tra HTTP qua cả cổng 8081 và 8082: `/api/v1/ready` trả ready, `/api/v1/products` trả đủ originalPriceFrom/discountedPriceFrom/discountPercent. Không nạp dữ liệu kiểm thử vào database bán hàng.

Mở Admin `http://localhost:8081`, web khách hàng `http://localhost:8082`; dùng Ctrl+F5 để lấy giao diện mới. Không cần chạy lại migration trên máy này. Các máy khác làm theo lệnh cập nhật ở trên. PostgreSQL/Mailpit/volume tạm dành cho kiểm thử đã được dọn.


### Kiểm chứng gộp xem/chỉnh sửa khuyến mãi

Đã chuyển cấu hình từ PromotionDetailPage sang PromotionConditions trong modal tại danh sách. Nút Chỉnh sửa và mã KM mở cùng cửa sổ; form sửa điều kiện nằm ngay trong cửa sổ này. Đường dẫn cũ redirect sang modal. Browser hồi quy đã sửa và lưu thông tin chương trình cùng ưu đãi cho cả PRODUCT/ORDER/VOUCHER, reload xác nhận dữ liệu còn nguyên và kiểm tra pathname luôn là /promotions. Luồng tạo ba loại và khách mua hàng tiếp tục đạt. Kết quả mới: 6 suite, 43/43 test passed (có trình duyệt thật); build Admin và typecheck workspace đạt. Không bổ sung API/migration cho thay đổi giao diện này.

Đã rebuild và cập nhật riêng service Admin bằng `docker compose up --build -d --no-deps --wait admin`. Admin healthy; HTTP cổng 8081 phục vụ bundle mới `index-YgydCRsG.js` có trình chỉnh sửa gộp và form ưu đãi nội tuyến. API/db/storefront/Mailpit tiếp tục healthy.


### Xóa toàn bộ khuyến mãi và đổi sang form trực tiếp

Theo xác nhận trực tiếp của người dùng, đã backup `.local/backups/halora-2026-10-18T06-11-53.431Z-c042c280.dump` rồi xóa trong một transaction: 4 chương trình, 3 cấu hình, 3 ledger lần dùng đầu, 13 snapshot ưu đãi và 6 lượt voucher. Đã bỏ khóa liên kết ưu đãi trên 2 dòng hàng; đối chiếu băm xác nhận toàn bộ nội dung tài chính đơn/dòng hàng (ngoài khóa đã bỏ), hóa đơn, thanh toán/hoàn tiền, số dư và bút toán kho không đổi. Cấu hình và lịch sử khuyến mãi còn 0. Bộ đếm mã và quy tắc xóa dữ liệu đã dùng của API không bị nới lỏng; thao tác riêng này có audit, không nằm trong migration/khởi động.

Đã bỏ toàn bộ khối bảng ưu đãi khỏi chỉnh sửa, thay bằng các trường trực tiếp và một nút Lưu thay đổi. Form responsive hai cột, một cột trên màn hình nhỏ, nội dung cuộn trong cửa sổ và nút lưu ở footer. Browser kiểm tra không còn bảng/Thêm ưu đãi; sửa cả thông tin chương trình, phần trăm và trần cho PRODUCT/ORDER/VOUCHER, reload xác nhận database lưu đúng. Jest: 6 suite, 43/43 test passed. Build Admin và typecheck đạt; còn cảnh báo bundle lớn hiện hữu. Không có API/migration mới cho giao diện này.

Đã cập nhật Docker Admin bằng `docker compose up --build -d --no-deps --wait admin`; tất cả service đang healthy. HTTP cổng 8081 phục vụ bundle `index-Br8oc9mT.js`, không còn chuỗi tìm kiếm/Thêm ưu đãi của bảng cũ, có nút Lưu thay đổi. Đối chiếu database sau triển khai: chương trình/cấu hình/lịch sử khuyến mãi đều 0 dòng.


### Hiển thị sản phẩm áp dụng ngay khi tạo — 18/10/2026

Bộ chọn sản phẩm đã có nhưng nằm dưới metadata, ngoài vùng đầu của modal. Đã chuyển các trường cấu hình theo loại lên ngay sau loại/tên chương trình, trước mô tả, thời gian và giới hạn chung cho cả tạo/sửa; đổi nhãn thành Sản phẩm áp dụng. Nhãn Trạng thái voucher phân biệt với trạng thái chương trình. Chrome kiểm tra vị trí bộ chọn nằm trong vùng nhìn thấy khi nội dung ở đầu, chọn sản phẩm thật qua API, tạo cả ba loại và đặt hàng thành công. 10/10 test của suite promotion-checkout đạt trên PostgreSQL 18 tạm, đã dọn container/volume kiểm thử; build Admin, git diff --check và cấu hình Compose đạt. Build vẫn có cảnh báo bundle lớn hiện hữu.

Đã build image và cập nhật riêng Docker Admin bằng `docker compose build admin` rồi `docker compose up -d --no-deps --wait admin`. Cổng 8081 phục vụ bundle `index-BEv9pOYZ.js` có nhãn mới; `/api/v1/ready` trả 200. Admin/API/db/storefront/Mailpit đều healthy. Không có thay đổi API/schema hoặc thao tác dữ liệu ứng dụng trong lần sửa vị trí trường này.


### Cấu hình số tiền giảm tối đa cho voucher — 18/10/2026

Form tạo/chỉnh sửa voucher hiển thị Số tiền giảm tối đa (VND) cạnh phần trăm/số tiền giảm, có ví dụ giảm 20%, tối đa 100.000đ. Dùng lại maxDiscountAmount đã có trong API/database; không thêm trường trùng hoặc migration. Để trống là không giới hạn, 0 là không giảm. Các loại PRODUCT/ORDER giữ nhãn và vị trí trần hiện hữu.

Đã chạy build Admin, kiểm tra Compose và git diff --check; suite promotion-checkout đạt 10/10, gồm Chrome thật tạo voucher 20% với trần 50.000đ, sửa thành 100.000đ, tải lại xác nhận và báo giá: tiền đủ điều kiện 240.000đ giảm 48.000đ, 670.000đ giảm đúng trần 100.000đ. Luồng giỏ/checkout với hai sản phẩm giảm voucher 86.000đ và lưu đơn tổng 374.000đ. Browser chờ phiên khách hàng được khôi phục trước thao tác mua. Dữ liệu chỉ ở database PostgreSQL 18 tạm; container/volume kiểm thử đã dọn. Ảnh kiểm chứng cục bộ: `.local/promotion-voucher-cap.png`.

Đã build và cập nhật riêng Docker Admin; cổng 8081 phục vụ bundle `index-BuIZPpde.js` có nhãn mới, ready trả 200. Admin/API/db/storefront/Mailpit đều healthy. Không sửa dữ liệu bán hàng trong lần cập nhật giao diện này. Build còn cảnh báo bundle lớn hiện hữu; lần này không chạy lại toàn bộ 6 suite.


### Gộp SQL và xóa toàn bộ dữ liệu Docker Halora — 18/10/2026

Đã chuyển sang duy nhất database/schema.sql, xóa SQL migration/seed và công cụ seed. Đã backup, xóa đúng hai volume dữ liệu của project Halora và tạo lại hệ thống trống; 40 bảng nghiệp vụ đều 0, uploads/Mailpit rỗng, giữ quyền/vai trò hệ thống và counter 0. Tài khoản bị xóa, không bootstrap lại. API mới và hai web đều healthy; ready hai cổng trả 200. Kiểm tra source/container chỉ còn một SQL, chạy lại bộ cài không đổi dữ liệu.

Build API/image, typecheck, Compose, 4/4 test bộ cài và db:verify-schema đạt. Toàn bộ 5 suite có 41/42 test đạt; 1 test browser khuyến mãi lỗi phiên khách hàng 401 gián đoạn từng thấy trước đó. Không tuyên bố toàn bộ test đạt. Chi tiết phạm vi, backup, kiểm tra và cách tạo lại admin: [database-consolidation.md](database-consolidation.md).


### Tạo lại admin sau dọn — 18/10/2026

Theo yêu cầu bổ sung, đã tạo tài khoản STAFF có username admin, mã TK01, hồ sơ NV01 và vai trò ADMIN trên Docker. Mật khẩu đúng lựa chọn người dùng được băm Argon2id trong thao tác một lần; không đưa vào SQL, tài liệu hoặc mã nguồn, không đổi quy tắc validation mật khẩu chung. Đã đồng bộ thông tin vào .local/bootstrap-admin.env bị Git/Docker bỏ qua. Không nạp lại dữ liệu nghiệp vụ khác.

Kiểm tra HTTP thực tế qua cổng 8081: đăng nhập 200, principal có username admin/vai trò ADMIN, truy cập danh sách tài khoản quản trị 200. Đã đăng xuất phiên kiểm chứng. Đây là thao tác dữ liệu riêng, không thay source ứng dụng hoặc chạy lại build/toàn bộ test. Các ghi nhận database/tài khoản rỗng ở bước dọn phía trên là trạng thái trước khi tạo lại admin.


### File ERD Mermaid — 18/10/2026

Đã tạo docs/architecture/halora-erd.mmd từ database/schema.sql: 45 bảng, 420 cột, 74 khóa ngoại. Đã đối chiếu số bảng/khóa ngoại với SQL; Mermaid 12.2.0 parse mô hình đúng đủ số lượng và render SVG thành công bằng Chrome headless. File không có Markdown fence, dữ liệu tài khoản hoặc dữ liệu nghiệp vụ. Chỉ thay tài liệu, không thay database/mã ứng dụng, không chạy lại build/test ứng dụng hoặc khởi động lại Docker. Bản kiểm chứng SVG và thư viện Mermaid chỉ ở .local bị Git bỏ qua; nguồn bàn giao là file .mmd.

### Cho phép bỏ trống thông tin tùy chọn của biến thể — 19/10/2026

Form tạo/sửa biến thể từng bỏ mất các trường nullable chưa nhập và gửi SKU rỗng nếu người dùng xóa nội dung, dẫn đến lỗi validation chung. Đã gửi rõ `null` cho màu sắc, dung tích, khối lượng và giá vốn trống; bỏ SKU rỗng để cấp tự động, giữ giá vốn bằng `0`. Bổ sung kiểm tra định dạng tiền tại ô nhập, hiển thị `fieldErrors` API và nhãn truy cập nút sửa SKU. Không thay OpenAPI/schema hoặc dữ liệu ứng dụng.

Build Admin (TypeScript/Vite), `git diff --check` và `docker compose config --quiet` đạt. Test hồi quy Chrome thật `creates and edits variants with optional fields empty through the actual admin UI` đạt trên PostgreSQL 18 riêng: giá `287.100` bị chặn tại form; `287100` tạo thành công khi mọi ô tùy chọn trống và SKU được nhập rồi xóa; sửa quy cách/giá vốn `0`, xóa lại thông tin và đọc lại qua API xác nhận `null`, tồn kho vẫn bằng 0. Chỉ chạy test hồi quy này (1 đạt, 24 test khác không được chọn), không chạy toàn bộ suite. Đã dọn container/volume kiểm thử. Ảnh kiểm chứng cục bộ: `.local/variant-optional-fields.png`. Build còn cảnh báo bundle lớn hiện hữu.

Đã build image và cập nhật riêng Docker Admin bằng `docker compose up -d --no-deps --wait admin`. HTTP cổng 8081 phục vụ bundle `index-Co38HGrn.js` có kiểm tra tiền mới, trang chủ và readiness đều trả 200. Admin/API/db/storefront/Mailpit healthy; migrate giữ trạng thái Exited (0). Không chạy khởi tạo database, bootstrap hoặc thay dữ liệu bán hàng.

### Rà soát toàn bộ form tùy chọn trên Admin — 19/10/2026

Đã đối chiếu các form tạo/sửa/xác nhận trong Admin với OpenAPI. Sửa lỗi mất trường nullable khi để trống mô tả loại sản phẩm/thương hiệu và mô tả/thành phần/công dụng sản phẩm; dùng chung chuẩn hóa văn bản trống và kiểm tra tiền VND, bảo toàn `0`/`false`. Bổ sung ánh xạ lỗi API cho form tạo/sửa ở 14 màn hình; trường mảng được tách đúng đường dẫn. Ảnh sản phẩm hiển thị rõ yêu cầu tệp và lỗi upload bắt buộc; trạng thái banner có quy tắc bắt buộc đúng hợp đồng. Danh sách từng form, trường tùy chọn và kết quả rà soát: [admin-form-validation.md](admin-form-validation.md). Không nới validation API hoặc sửa schema SQL.

Build Admin trên host và build image Docker (TypeScript/Vite), `git diff --check`, `docker compose config --quiet` đạt. Lượt kiểm thử cuối chạy riêng nhóm `optional` trong `integration.test.ts`: **4/4 test Chrome thật đạt, 24 test khác không được chọn**. Bao phủ tạo/sửa loại sản phẩm, thương hiệu, sản phẩm; biến thể/SKU tự cấp; banner và ảnh sản phẩm không có thông tin phụ; cả ba loại khuyến mãi không mô tả/không trần, chuyển giới hạn từ `null` sang `0` rồi về `null`; phiếu nhập giá vốn 0, ghi nhận nhập/điều chỉnh không ghi chú; thanh toán không mã đối soát/ghi chú; lập/sửa/xóa ghi chú/phát hành hóa đơn. Các kiểm tra đọc lại API xác nhận dữ liệu đã lưu; ảnh sản phẩm thiếu tệp và giá có dấu phân cách báo lỗi tại form. Chỉ dùng database PostgreSQL 18 có tên ngẫu nhiên trong container riêng, đã xóa database/container/volume kiểm thử. Không chạy lại toàn bộ bộ test; build còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker Admin; HTTP cổng 8081 phục vụ bundle `index-BUbbz0OF.js`, trang chủ/readiness trả 200. Admin/API/db/storefront/Mailpit healthy, migrate vẫn Exited (0). Không thay dữ liệu nghiệp vụ, thông tin đăng nhập, uploads hoặc database ứng dụng. Ảnh kiểm chứng chỉ trong `.local`: `admin-optional-catalog.png`, `admin-optional-media-promotions.png`, `admin-optional-documents.png`, `variant-optional-fields.png`.

### ADMIN cấp tài khoản khách hàng/nhân viên tại mục Tài khoản — 19/10/2026

Thêm nút **Cấp tài khoản** tại `/accounts`, chỉ hiện với ADMIN. Hỗ trợ khách hàng mới, nhân viên mới và nhân viên hoạt động chưa có tài khoản; chọn vai trò nhân viên ngay khi cấp hoặc để gán sau. Thêm `POST /admin/accounts`, schema/kiểu `CreateAccountInput` và API client `accounts.createAdmin`; mapping, README và kiến trúc backend đã cập nhật. API kiểm tra ADMIN và quyền cố định `employees.createAccount`, giữ CUSTOMER riêng, băm mật khẩu, tạo tài khoản/hồ sơ/giỏ/vai trò/audit trong cùng transaction. Nhân viên có sẵn được khóa hàng, giữ thông tin hồ sơ, không cấp chồng hoặc thay mật khẩu tài khoản cũ. Không sửa schema SQL/quyền vai trò hoặc chạy bootstrap.

Build API client, API và Admin trên host; build image API/Admin; `git diff --check` và `docker compose config --quiet` đạt. Nhóm `provision` trong `integration.test.ts` đạt **3/3 test** (28 test khác không được chọn): hai test API xác nhận đăng nhập đúng realm, CUSTOMER cố định, chặn người không phải ADMIN, dữ liệu trùng/thiếu/sai loại, từ chối nhân viên ngừng hoạt động; hai yêu cầu cùng cấp cho một nhân viên trả 201/409 và chỉ tạo một tài khoản, giữ vai trò và hồ sơ trước đó. Chrome thật cấp đủ ba chế độ từ trang Tài khoản, gán SALES cho nhân viên, kiểm tra đăng nhập tài khoản vừa cấp, danh sách cập nhật và giữ form khi lỗi trùng. Ảnh cục bộ: `.local/account-provisioning.png`. Chỉ dùng PostgreSQL 18/database tên ngẫu nhiên riêng; đã dọn container/volume thử nghiệm. Không tạo tài khoản trên database ứng dụng trong quá trình kiểm thử; không chạy lại toàn bộ bộ test. Cảnh báo bundle lớn của Vite vẫn còn.

Đã cập nhật riêng API/Admin bằng `docker compose up -d --no-deps --wait api admin`. HTTP cổng 8081 phục vụ bundle `index-DHmuobOn.js`; trang chủ/readiness trả 200 và Swagger đang phục vụ `POST /admin/accounts`. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0) từ lần khởi tạo trước. Không khởi tạo lại schema hoặc thay thông tin đăng nhập hiện có.

### Nhân viên cấp tài khoản khách hàng, ADMIN cấp tài khoản nhân viên — 19/10/2026

Theo yêu cầu tiếp theo, `POST /admin/accounts` cho mọi STAFF đang hoạt động tạo CUSTOMER, gồm cả nhân viên chưa có vai trò. STAFF đích vẫn kiểm tra ADMIN, cho cả tạo hồ sơ mới và cấp cho hồ sơ có sẵn. Endpoint cũ cấp tại chi tiết nhân viên giữ giới hạn ADMIN. Từ chối payload CUSTOMER có roleIds/employeeId/position; không mở quyền đọc danh sách tài khoản, đổi trạng thái hoặc gán vai trò. Không đổi bảng quyền/vai trò, schema SQL hoặc thông tin đăng nhập đã có. OpenAPI, ghi chú kiểu/API client, README, kiến trúc và mapping đã đồng bộ chính sách mới.

Menu Tài khoản hiện cho nhân viên; người thiếu `accounts.read` nhận màn hình cấp khách hàng, loại CUSTOMER bị khóa và không có trường vai trò/hồ sơ nhân viên. Không tải danh sách tài khoản/nhân viên/vai trò trên màn hình này. Trang Phân quyền chặn và không gọi API vai trò khi thiếu quyền. ADMIN vẫn có danh sách và đủ các chế độ cấp tài khoản.

Build API client/API/Admin trên host và image API/Admin đạt; TypeScript, `git diff --check`, `docker compose config --quiet` đạt. Nhóm `provision` đạt **5/5 test** trên PostgreSQL 18 tách biệt, 28 test khác không được chọn. Matrix kiểm tra SALES/WAREHOUSE/ACCOUNTANT/chưa gán vai trò đều tạo được khách đăng nhập có giỏ; bị chặn tạo STAFF mới, liên kết hồ sơ nhân viên, endpoint cấp cũ, chèn ADMIN, gán vai trò và đổi trạng thái tài khoản. Quyền đọc nhân viên giữ theo permission hiện có. Nhân viên bị khóa không cấp được tài khoản mới. Chrome thật xác nhận nhân viên vào mục Tài khoản, tạo khách thành công, không có lựa chọn STAFF và không phát sinh GET danh sách tài khoản/vai trò/nhân viên; tải lại vẫn đúng, vào `/roles` bị chặn. Các test ADMIN và cạnh tranh hồ sơ có sẵn tiếp tục đạt. Ảnh cục bộ: `.local/staff-customer-provisioning.png`. Đã dọn database/container/volume thử nghiệm; không tạo dữ liệu kiểm thử trong database ứng dụng. Không chạy lại toàn bộ suite; Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng API/Admin bằng `docker compose up -d --no-deps --wait api admin`; bundle cổng 8081 là `index-DI9J6DOf.js`, trang chủ/readiness trả 200, Swagger có chính sách STAFF tạo CUSTOMER. Admin/API/db/storefront/Mailpit healthy; migrate giữ Exited (0), không chạy lại khởi tạo hoặc bootstrap.

### Bỏ lựa chọn hồ sơ nhân viên khi cấp tài khoản — 19/10/2026

Form `/accounts` luôn tạo hồ sơ mới cùng tài khoản. Đã xóa ô Hồ sơ nhân viên, bộ chọn nhân viên có sẵn, trạng thái/tìm kiếm/truy vấn danh sách và nhánh submit `employeeId` khỏi `CreateAccountModal`. Chọn loại Nhân viên sẽ nhập trực tiếp họ tên, điện thoại và chức vụ. Quyền ADMIN/nhân viên giữ nguyên; API liên kết hồ sơ có sẵn vẫn giữ tương thích, không sửa OpenAPI/schema hoặc backend. README, kiến trúc và mapping đã cập nhật.

Build Admin trên host và image Docker, `git diff --check`, `docker compose config --quiet` đạt. Nhóm `provision` đạt 5/5 test (28 test khác không được chọn); Chrome xác nhận không còn hai bộ chọn hồ sơ/nhân viên, tạo CUSTOMER/STAFF kèm hồ sơ mới đúng thông tin và đăng nhập được; kiểm thử nhân viên chỉ tạo CUSTOMER và giới hạn API vẫn đạt. Database PostgreSQL 18 riêng cùng container/volume đã dọn, không tạo dữ liệu kiểm thử vào ứng dụng. Không chạy toàn bộ suite; build còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker Admin; cổng 8081 phục vụ `index-C7GIpASE.js`, trang chủ/readiness trả 200. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0). Không khởi động lại API hoặc chạy lại khởi tạo/ bootstrap trong thay đổi giao diện này.

### Dùng vai trò thay cho vị trí/chức vụ riêng — 19/10/2026

Đã bỏ ô Vị trí / Chức vụ ở form cấp tài khoản, form tạo/sửa hồ sơ, cột danh sách và thông tin chi tiết nhân viên. Vai trò vẫn lấy từ `roleIds` và bảng vai trò nhân viên. OpenAPI/API client cho phép bỏ `position` và đánh dấu deprecated để tương thích client cũ. Tạo hồ sơ không gửi trường này sẽ lưu chuỗi rỗng trong cột legacy; cập nhật không gửi sẽ giữ giá trị cũ. Không suy ra quyền từ chức vụ, không đổi schema SQL hay dữ liệu đã có. README, kiến trúc, mapping và bảng rà soát form đã đồng bộ.

Build API client/API/Admin trên host và image API/Admin đạt; `git diff --check`, `docker compose config --quiet` đạt. Nhóm `provision` đạt **5/5 test** (28 test khác không được chọn) trên PostgreSQL 18 riêng. Chrome thật tạo CUSTOMER/STAFF từ Tài khoản và tạo/sửa hồ sơ nhân viên khi không có ô chức vụ; đọc lại xác nhận `position` rỗng và vai trò SALES đúng. Matrix quyền nhân viên chỉ cấp CUSTOMER, ADMIN cấp STAFF và cạnh tranh cấp cho hồ sơ có sẵn vẫn đạt. Đã dọn database/container/volume thử nghiệm, không tạo dữ liệu kiểm thử trên database ứng dụng. Không chạy toàn bộ suite; Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng API/Admin bằng `docker compose up -d --no-deps --wait api admin`. Cổng 8081 phục vụ `index-BD8j20RV.js`, trang chủ/readiness trả 200; Swagger xác nhận EmployeeInput không bắt buộc position và đánh dấu deprecated. Admin/API/db/storefront/Mailpit healthy; migrate giữ Exited (0). Không khởi tạo lại database, bootstrap hoặc đổi mật khẩu.

### Nhập giá trực tiếp cho sản phẩm không có biến thể — 19/10/2026

Form tạo sản phẩm mặc định Không có biến thể, nhập giá bán bắt buộc, giá vốn tùy chọn và ngưỡng cảnh báo. Có nhiều biến thể giữ luồng nhập giá theo SKU sau. `ProductCreateInput.initialVariant` cho API tạo sản phẩm, SKU tên/trạng thái theo sản phẩm, số dư kho 0 và audit trong một transaction; bỏ trường này giữ tương thích luồng tạo cũ. Trang chi tiết sản phẩm chưa có SKU có Thiết lập giá bán; một SKU có Chỉnh sửa giá bán, giữ tên/quy cách khi sửa. Không chỉnh tồn kho, không thêm giá vào bảng products, không đổi schema SQL. Đã đồng bộ OpenAPI, API client, README, kiến trúc và mapping.

Build API client/API/Admin trên host và image API/Admin đạt; storefront typecheck, `git diff --check`, `docker compose config --quiet` đạt. Lượt cuối nhóm `single-SKU|optional catalog|edits variants` đạt **4/4 test** (31 test không được chọn) trên PostgreSQL 18 riêng. Bao phủ tạo sản phẩm có giá, một SKU duy nhất, giá vốn/ngưỡng bằng 0, giá bán 0, trường tùy chọn trống, Idempotency-Key không tạo lặp, public API đọc đúng giá, không thêm bút toán kho. Ràng buộc tạm chỉ trên database thử nghiệm chủ động làm lỗi tạo SKU và xác nhận rollback sản phẩm, sau đó được gỡ; dữ liệu tiền sai/thiếu và chèn tồn kho bị chặn. Chrome thật xác nhận giá bắt buộc, chặn dấu phân cách, tạo trực tiếp, sửa giá và thiết lập giá cho sản phẩm cũ; luồng nhiều biến thể và form sản phẩm tùy chọn tiếp tục đạt. Đã xem ảnh `.local/single-product-price.png`. Database/container/volume thử nghiệm đã dọn; không chạy toàn bộ suite, Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker API/Admin; cổng 8081 phục vụ bundle `index-B0GrJLvP.js`, trang chủ/readiness trả 200, Swagger dùng ProductCreateInput với initialVariant.salePrice bắt buộc. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0). Không chạy lại khởi tạo, bootstrap hoặc tạo dữ liệu kiểm thử trên database ứng dụng.

### Phân biệt rõ biến thể khi lập phiếu nhập — 19/10/2026

Ô chọn trước đây gửi đúng variantId nhưng ghép SKU, tên sản phẩm và tên biến thể trên một dòng, khiến tên sản phẩm dài che mất biến thể. Đã ưu tiên `SKU · tên biến thể` ở giá trị chọn, dropdown xuống dòng và hiển thị tên sản phẩm riêng bên dưới; tooltip chứa đủ thông tin, tìm theo SKU/tên biến thể/sản phẩm như trước. Áp dụng qua BusinessCodeSelect dùng chung. Form phiếu nhập có nhãn Biến thể / SKU, Số lượng nhập, Đơn giá nhập (VND), bố cục responsive và hướng dẫn mỗi biến thể một dòng. Không đổi API, schema, variantId hoặc cách ghi kho. README, kiến trúc và mapping đã cập nhật.

Build Admin trên host và Docker (bao gồm API client), `git diff --check`, `docker compose config --quiet` đạt. Lượt cuối nhóm `distinguishes variant|optional document` đạt **2/2 test Chrome thật**, 34 test khác không được chọn. Test tạo sản phẩm tên dài với ba biến thể, tìm/chọn riêng hai biến thể theo tên, xác nhận nhãn/dropdown, snapshot và variantId đúng; bản nháp giữ kho 0/0/0, ghi nhận tăng đúng 20/8/0. Nhóm hồi quy phiếu nhập, điều chỉnh, thanh toán và hóa đơn với trường tùy chọn trống tiếp tục đạt. Đã xem ảnh `.local/receipt-variant-picker.png`. Chỉ dùng PostgreSQL 18/database tên ngẫu nhiên riêng, đã dọn container/volume thử nghiệm. Không chạy toàn bộ suite; Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker Admin bằng `docker compose up -d --no-deps --wait admin`; cổng 8081 phục vụ `index-BbayGxKv.js`, trang chủ/readiness trả 200. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0). Không khởi động lại API, khởi tạo schema hoặc thay dữ liệu nghiệp vụ trên ứng dụng.

### Căn thẳng hàng ba ô nhập phiếu nhập — 19/10/2026

Thêm CSS riêng cho `.goods-receipt-item-row`: căn trên, giữ nhãn một dòng, đồng bộ ô chọn SKU/số lượng/đơn giá cao 32px và chuyển wrapper ô tiền có addon sang block để bỏ lệch baseline. Phạm vi chỉ các dòng hàng của phiếu nhập; giữ cách chia cột responsive hiện có. README và kiến trúc đã cập nhật; không đổi dữ liệu, API hoặc schema.

Build Admin trên host và Docker, `git diff --check`, `docker compose config --quiet` đạt. Chạy lại kiểm thử Chrome hiện hữu `distinguishes variant` trên PostgreSQL 18 tách biệt: 1 đạt, 35 test khác không được chọn. Đã xem ảnh `.local/receipt-variant-picker.png`, ba ô cùng hàng và chiều cao; kiểm thử tạo/ghi nhận hai SKU vẫn đạt. Đã dọn database/container/volume thử nghiệm; không thêm test mới hoặc chạy toàn bộ suite. Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker Admin, cổng 8081 phục vụ `index-B1xqeUwC.js`, trang chủ/readiness trả 200. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0); không khởi động lại API hoặc chạy khởi tạo/ bootstrap.

### Sửa lỗi Không tìm thấy dữ liệu khi tạo phiếu nhập — 19/10/2026

Log thực tế có POST phiếu nhập trả 404. Kiểm tra chỉ đọc xác nhận NCC01 hoạt động nhưng chưa có liên kết SKU ACTIVE; form cũ lại cho chọn SKU từ toàn bộ tồn kho, sau đó db.one tra liên kết cung ứng trả lỗi chung. Không tự tạo liên kết hoặc thay dữ liệu nghiệp vụ.

Form hiện đợi chọn nhà cung cấp, chỉ tải SKU cung ứng ACTIVE qua API client suppliers.listVariants (đủ trang), cache theo nhà cung cấp và tìm theo mã/tên. Có hướng dẫn khi rỗng, link liên kết mở tab mới và nút làm mới SKU; đổi nhà cung cấp xóa SKU cũ, giữ lượng/giá. Lỗi tải dữ liệu vẫn có thử lại. Backend tạo/sửa phiếu trả 400 với lỗi đúng supplierId hoặc items.{index}.variantId khi thiếu nhà cung cấp/SKU/liên kết hay liên kết ngừng hoạt động. Kiểm tra trước ghi chứng từ, giữ bản nháp và kho khi lỗi. OpenAPI, ghi chú API client, README, kiến trúc và mapping đã cập nhật; không sửa schema/quyền.

Build API/Admin trên host, API client/API/Admin trong Docker, git diff --check và docker compose config --quiet đạt. Lượt cuối nhóm receipt|optional document đạt **4/4 test**, 34 test không được chọn: lỗi thiếu/ngừng liên kết và đúng dòng, nhà cung cấp/SKU không còn tồn tại, không tạo chứng từ hoặc đổi kho khi thất bại; sửa nháp lỗi giữ dòng cũ; ghi nhận chống lặp và bảo toàn liên kết lịch sử. Chrome xác nhận khóa ô trước chọn nhà cung cấp, chỉ hiện SKU đúng nhà cung cấp, rỗng có hướng dẫn, thêm liên kết/làm mới không mất form, đổi nhà cung cấp giữ lượng/giá; liên kết bị ngừng sau khi chọn báo lỗi tại ô, kích hoạt rồi gửi lại thành công. Nhóm chứng từ tùy chọn trống tiếp tục đạt. Database PostgreSQL 18 tên ngẫu nhiên/container/volume thử nghiệm đã dọn. Không chạy toàn bộ suite; Vite còn cảnh báo bundle lớn hiện hữu.

Đã cập nhật riêng Docker API/Admin bằng --no-deps --wait; cổng 8081 phục vụ index-u94VG2jO.js, trang chủ/readiness trả 200, Swagger có response validation 400. Admin/API/db/storefront/Mailpit healthy, migrate giữ Exited (0). Không chạy khởi tạo hoặc bootstrap, không sửa dữ liệu ứng dụng khi kiểm chứng.


## Sắp xếp bảng quản trị theo mã hiển thị — 20/10/2026

Các danh sách chính, tồn kho và các bảng SKU/đơn hàng trong trang chi tiết gửi mã tương ứng với sortOrder=asc. API so sánh tiền tố/phần số trước phân trang, có khóa phụ ổn định; OpenAPI, ghi chú ListQuery, README, kiến trúc và mapping được cập nhật cùng thay đổi. Không đổi schema hay dữ liệu nghiệp vụ.

Kiểm chứng: pnpm build đạt cho API client/API/Admin/Storefront; pnpm test đạt 5/5 suite, 45 test thành công và 13 test trình duyệt/SMTP tùy chọn không chạy. Hai kiểm thử bổ sung xác nhận mã 98/99/100/101 qua lọc, hai trang và chiều giảm; 17 endpoint danh sách chấp nhận đúng trường mã/SKU và trả thứ tự tăng dần. Database kiểm thử cấu hình sẵn không chạy nên lượt kiểm chứng cuối dùng PostgreSQL 18/container tên ngẫu nhiên, database riêng theo suite; đã dọn container/volume sau test. Không ghi dữ liệu test vào database ứng dụng. Vite vẫn có cảnh báo bundle lớn hiện hữu; không chạy kiểm thử trình duyệt trong lượt này.

Docker: build riêng API/Admin đạt, cập nhật bằng docker compose up -d --no-deps --wait api admin; không chạy khởi tạo hay bootstrap. Admin/API/db/storefront/Mailpit đều running healthy. Trang quản trị cổng 8081 và /api/v1/ready trả 200, HTML phục vụ bundle index-CUBRPEij.js. docker compose config --quiet và git diff --check đạt.


## Phiếu nhập lấy giá vốn từ liên kết nhà cung cấp–SKU — 20/10/2026

Đã bỏ ô nhập đơn giá trong form lập phiếu; giá vốn báo giá hiển thị chỉ đọc từ cùng cache dữ liệu cung ứng với bộ chọn SKU. Đổi nhà cung cấp xóa SKU cũ và giá hiển thị, giữ số lượng; làm mới liên kết cập nhật giá báo và SKU ACTIVE mà không mất form. Không dùng giá vốn tham khảo của sản phẩm và không thay giá chưa tải được bằng 0. Dòng request POST/PATCH chỉ gửi variantId/quantity; OpenAPI và GoodsReceiptItemInput bỏ unitCost đầu vào, từ chối trường giá do máy khách gửi. Response/chứng từ/PDF vẫn giữ unitCost.

Backend khóa chia sẻ nhà cung cấp và liên kết cung ứng ACTIVE trong transaction, lấy quotedCostPrice đúng cặp supplierId/variantId để tính đơn giá, thành tiền và tổng phiếu bằng BigInt. Giá 0 hợp lệ. Tạo/sửa nháp chốt theo báo giá hiện tại; đọc phiếu/ghi nhận không lấy lại báo giá. Thay giá ở nhà cung cấp không đổi phiếu đã lưu hoặc đã ghi nhận. Giữ quy tắc bản nháp chưa cộng kho, ghi nhận chống lặp và không sửa chứng từ POSTED. Không sửa schema, không chạy chuyển đổi hoặc cập nhật giá trên phiếu cũ. README, kiến trúc, mapping và rà soát form đã đồng bộ.

Kiểm chứng: pnpm build đạt cho toàn workspace. Lượt pnpm test cuối đạt 5/5 suite, 46 test thành công, 13 test trình duyệt/SMTP tùy chọn bỏ qua. Nhóm receipt|optional document|distinguishes variant bật Chrome đạt 6/6 test (35 test không được chọn), gồm 3 luồng trình duyệt thật: đổi NCC/giá báo và khôi phục liên kết; nhiều SKU giá khác nhau; giá 0, ghi nhận và chứng từ/thanh toán. Kiểm thử API xác nhận chọn đúng giá theo NCC thay vì referenceCostPrice, từ chối giá tự gửi, tổng tiền, giá 0, chốt lại khi sửa nháp và giữ snapshot khi báo giá thay đổi trước/sau ghi nhận. Trình duyệt xác nhận request không có unitCost và không có ô nhập giá. Đã xem ảnh form mới tại .local/receipt-variant-picker.png. PostgreSQL 18/database tên ngẫu nhiên dùng riêng cho test; container/database thử nghiệm đã dọn. Không chạy toàn bộ nhóm trình duyệt hoặc SMTP. Vite còn cảnh báo bundle lớn hiện hữu.

Docker API/Admin build đạt và đã cập nhật bằng docker compose up -d --no-deps --wait api admin; không chạy db:init/bootstrap. Admin/API/db/storefront/Mailpit đều running healthy. Trang cổng 8081 và /api/v1/ready trả 200; HTML phục vụ index-YoAT_p_k.js. Swagger runtime xác nhận GoodsReceiptItemInput chỉ có variantId/quantity và additionalProperties=false. docker compose config --quiet và git diff --check đạt.


## Chặn mua vào ngưỡng cảnh báo kho — 20/10/2026

Số lượng được mua của mỗi SKU = max(0, tồn thực tế - lowStockThreshold). Tồn 50/ngưỡng 10: 40 được mua, 41–50 bị từ chối; ở ngưỡng hoặc dưới ngưỡng báo hết hàng. Ngưỡng 0 vẫn cho phép mua hết tồn. Không đổi cấu hình ngưỡng, schema hay dữ liệu nghiệp vụ hiện có. GET chi tiết sản phẩm công khai và giỏ hàng thêm availableQuantity; tồn thực tế vẫn giữ trong stockQuantity. Bộ lọc inStock dùng số có thể bán. Storefront dùng giới hạn mới cho hiển thị, nhập số lượng, tăng giỏ, chọn thanh toán và đặt đơn; giỏ cũ vượt mức có cảnh báo, nút giảm đưa về mức hiện tại. API client, OpenAPI, README, kiến trúc và mapping đã đồng bộ.

Backend kiểm tra lượng cộng dồn khi thêm giỏ, sửa giỏ, báo giá giỏ/thanh toán, tạo/sửa đơn và xác nhận đơn, trả 409 INSUFFICIENT_STOCK kèm số tối đa hoặc hết hàng. Quote/đặt hàng khóa chia sẻ SKU rồi số dư; xác nhận khóa SKU trước khóa cập nhật số dư, đọc lại ngưỡng và tồn trước xuất kho. Đơn chờ vẫn không giữ kho. Hủy đơn hợp lệ hoàn kho một lần; nhập/điều chỉnh vẫn phản ánh tồn thực tế theo quy trình hiện có, không bị áp mức giữ của xuất bán.

Kiểm chứng: pnpm build toàn workspace đạt. pnpm test đạt 5/5 suite, 48 test thành công và 14 test trình duyệt/SMTP tùy chọn không chạy. Nhóm low-stock threshold bật Chrome đạt 3/3 test (41 test không được chọn): 50/10, mọi số 41–50 ở các endpoint báo giá/đặt đơn; cộng dồn giỏ, sửa giỏ/đơn, thay ngưỡng sau báo giá; ngưỡng bằng tồn và ngưỡng 0; hai xác nhận 40 cùng lúc chỉ một thành công, còn 10 và chỉ một bút toán bán, hủy lặp không hoàn kho lặp. Chrome xác nhận max=40, khóa mua 41/50, khóa tăng giỏ ở 40, tồn giảm 45 thì giỏ 40 bị chặn và giảm về 35, đặt/xác nhận 35 giữ 10 rồi trang sản phẩm báo hết hàng. Đã xem ảnh .local/storefront-low-stock-limit.png. Các kiểm thử mua hết đơn vị cuối dùng ngưỡng 0 rõ ràng; trường hợp ngưỡng dương có test riêng. Database/PostgreSQL 18/container thử nghiệm tên ngẫu nhiên đã dọn; không đưa dữ liệu test vào database ứng dụng. Không chạy toàn bộ nhóm Chrome hoặc SMTP; cảnh báo bundle Admin lớn vẫn hiện hữu.

Docker API/Storefront build đạt và đã cập nhật bằng docker compose up -d --no-deps --wait api storefront. Không chạy db:init/bootstrap hoặc chuyển đổi database. Admin/API/db/storefront/Mailpit đều running healthy. Cổng 8081, 8082 và readiness qua cả hai web trả 200; storefront phục vụ index-Cjlsad5y.js. Swagger runtime có availableQuantity bắt buộc trong PublicProductVariant/CartItem; response sản phẩm công khai đã kiểm tra có số khả dụng hợp lệ. docker compose config --quiet và git diff --check đạt.


## Form voucher tinh gọn và lưu nguyên tử — 20/10/2026

Đã hoàn thành yêu cầu tại docs/handoff/voucher-program-form.md. Form voucher một mã có bốn nhóm, một discountValue đổi đơn vị %/VNĐ, mã nhập/tạo trước lưu, trần chỉ cho %, đơn tối thiểu mặc định 0, một tổng lượt, mỗi khách mặc định 1, thời gian và một trạng thái chương trình. Bỏ mô tả, tổng lượt chương trình và trạng thái voucher khỏi DOM/state/validation/payload của luồng này. Fixed gỡ trần khỏi state/payload; mã chuẩn hóa hoa, không trùng; giá trị giảm > 0; mỗi khách nguyên dương; kết thúc sau bắt đầu. Giữ theme, desktop hai cột/mobile một cột, khoảng cách gọn, một vùng cuộn và footer cố định trong modal.

API mới cấp mã và tạo/sửa chương trình+mã trong cùng transaction; giữ optimistic versions, dữ liệu mô tả cũ và snapshot đơn. Chỉ một cap voucher được ghi, program cap null; trạng thái chương trình quản lý hiệu lực, mã lưu ACTIVE. Tương thích một mã cũ bằng giới hạn hiệu lực min các cap khác null và ánh xạ inactive sang paused; fixed cap cũ được giữ mức giảm hiệu lực. Schema một-nhiều vẫn được bảo toàn; editor nhiều mã cũ có thông báo và giữ các giới hạn/trạng thái khác phạm vi. Không đổi database/schema.sql, migration, quyền hoặc dữ liệu nghiệp vụ đang dùng. Kiểm tra chỉ đọc đầu phiên cho thấy 0 chương trình voucher trong database ứng dụng; không tự tạo voucher thật để lấp giao diện. Chương trình ACTIVE phải tạm dừng trước xóa; đã từng dùng vẫn không thể xóa dù đã hủy/sửa bỏ ưu đãi.

Kiểm chứng: pnpm build toàn workspace đạt; Docker API/Admin build và TypeScript đạt trên nguồn cuối. pnpm test đạt 5/5 suite, 52 test thành công, 14 test trình duyệt/SMTP tùy chọn không chạy. Toàn bộ promotion-checkout.test.ts bật Chrome đạt 14/14. Kiểm tra bổ sung trình duyệt trên giao diện cuối đạt 1/1 (13 test khác không được chọn): tạo PRODUCT/ORDER/VOUCHER thật, tạo mã rồi chuẩn hóa, trường bị loại không có trong DOM/payload, chuyển %/fixed và lưu fixed không gửi cap, tổng lượt 0 và bỏ trống null, mở sửa đọc đúng, desktop/mobile không tràn, một vùng cuộn/footer trong màn hình, áp/xóa voucher ở cart, đi checkout và đặt đơn lưu tiền đúng. Các test backend kiểm tra mặc định thiếu field cũ, trùng mã/rollback không tạo chương trình thừa, phiên bản cũ, ngày/giá trị không hợp lệ, legacy caps/status/description và nhiều mã, rollback metadata khi lượt mỗi khách thấp hơn HELD, hết hạn/tối thiểu/per-customer/global cap, hai khách cạnh tranh một lượt, Idempotency-Key, HELD/USED/RELEASED và snapshot bất biến. Các phép tính PRODUCT/ORDER và kết hợp ba loại vẫn đạt.

Đã xem ảnh .local/voucher-editor-desktop.png và .local/voucher-editor-mobile.png; các ảnh được tạo lại sau tinh chỉnh khoảng cách cuối. PostgreSQL 18 và các database/container thử nghiệm tên ngẫu nhiên đã dọn. Không chạy toàn bộ test Chrome của các module khác hoặc SMTP trong lượt này; Vite vẫn có cảnh báo bundle Admin lớn hiện hữu. Không có hạng mục chức năng bị chặn; giới hạn tương thích nhiều mã được giải thích trong báo cáo.

Đã đưa API/Admin lên Docker bằng --no-deps --wait, không db:init/bootstrap. Admin/API/db/storefront/Mailpit đều running healthy. Trang cổng 8081 và readiness trả 200, bundle index-CKv_dSFr.js. Swagger runtime có đủ ba endpoint mới và input voucher không chứa description/discountPercent, dùng một discountValue với code bắt buộc và ba trạng thái. docker compose config --quiet và git diff --check đạt. README, kiến trúc, mapping, bảng rà soát form và OpenAPI/API client đã đồng bộ.

## Mã voucher tự đặt — 20/10/2026

Theo yêu cầu bổ sung, bỏ ràng buộc VC + số ở cả form một mã, editor nhiều mã cũ, API nguyên tử, CRUD voucher cũ và OpenAPI. Chấp nhận BEAUTY01, SALE10, WELCOME, mã có gạch nối/gạch dưới hoặc ký tự tiếng Việt; 1–255 ký tự, trim, chuẩn hóa hoa, unique không phân biệt hoa/thường. Nút tự động vẫn cấp VC01…; mã đã cấp không đổi. Checkout tìm mã không phân biệt hoa/thường và lưu snapshot mã đã chốt như trước.

Nguồn database/schema.sql đổi check voucher sang độ dài. Hàm halora_track_code bỏ qua mã tự đặt không đúng dạng VC + số và hậu tố vượt bigint, tránh lỗi NULL/overflow hoặc làm nhảy bộ đếm khi dùng mã như SALE10. Thêm lệnh chuyển đổi riêng db:upgrade-voucher-codes, kiểm tra baseline/check/thân hàm cũ, transaction và khóa, rollback khi sai nguồn, giữ dữ liệu/counter/version/snapshot, cập nhật SHA-256 và chạy lặp an toàn. Không đưa chuyển đổi vào startup.

Kiểm chứng: pnpm build đạt toàn workspace; pnpm test đạt 5/5 suite, 55 test đạt, 14 test trình duyệt/SMTP tùy chọn không bật trong lần chạy toàn bộ. promotion-checkout.test.ts bật trình duyệt đạt 15/15, gồm tạo BEAUTY01 qua form, mở sửa và đặt hàng thật trên database kiểm thử riêng; ảnh desktop đã kiểm tra. Test bổ sung kiểm tra mã không đuôi số, ký tự tự đặt, mã dài 255 với hậu tố rất lớn, mã trùng hoa/thường, tự cấp tiếp đúng số, checkout và snapshot. Schema installation đạt 6/6, gồm nâng từ check cũ mà giữ nguyên voucher VC42 và bộ đếm, từ chối baseline/check sai, chạy lặp và db:init sau nâng cấp. db:verify-schema đạt, import trực tiếp và bộ cài nhất quán. Database/container kiểm thử tên ngẫu nhiên đã dọn.

Đã sao lưu database đang dùng tại .local/backups/halora-2026-10-20T09-01-16.653Z-2dd894e5.dump. Baseline Docker lưu từ trước lần xuất schema có SHA-256 khác nguồn hiện tại; đã đối chiếu database với nguồn cũ trên database ngẫu nhiên: bảng/sequence/view, cột, constraints, index, hàm, trigger và quyền/vai trò đều khớp. Chỉ sau đối chiếu mới truyền --from-baseline đã xác minh cho lệnh chuyển đổi riêng. Chuyển đổi thành công, chạy lại không đổi dữ liệu; bộ khởi tạo nguồn mới báo đã cài, không áp lại DDL. Đối chiếu đầy đủ sau chuyển đổi tiếp tục khớp nguồn SQL mới. Không reset, bootstrap, xóa volume hoặc nạp dữ liệu nghiệp vụ vào database ứng dụng.

API/Admin đã build và cập nhật Docker bằng --no-deps --wait; admin/api/db/storefront/Mailpit đều running healthy. HTTP admin và readiness 200, bundle index-BSBUO0k0.js có gợi ý BEAUTY01. Swagger runtime của cả hai input có maxLength 255 và không còn pattern tiền tố. docker compose config --quiet và git diff --check đạt. README, AGENTS, kiến trúc, từ điển dữ liệu, mapping, bảng validation, tài liệu form và API client đã đồng bộ. Chưa chạy toàn bộ test trình duyệt của module khác hoặc SMTP trong lượt này; cảnh báo bundle Admin lớn của Vite vẫn còn.

# Bước xuất chỉ cấu trúc trước khi làm rõ yêu cầu — 22/10/2026

- Nguồn: service Compose `db`, database `halora`, PostgreSQL 18.6; API thực tế kết nối `db:5432`. Kết nối host `127.0.0.1:5433` bị từ chối, không dùng database PostgreSQL Windows thay thế.
- `database/schema.sql`: 45 bảng, 19 view, 74 khóa ngoại; chỉ có cấu hình 5 vai trò, 68 quyền, 143 liên kết cấp quyền, 17 bộ đếm được đặt 0 trong bản xuất và một baseline; không có dữ liệu nghiệp vụ/tài khoản.
- Đạt: import trong transaction vào database ngẫu nhiên riêng, đối chiếu 12 nhóm cấu trúc/cấu hình trực tiếp với nguồn, kiểm tra 40 bảng nghiệp vụ/hỗ trợ rỗng và bộ đếm 0, bộ cài tiếp nhận SQL import, chạy lại không áp DDL. Database thử đã xóa; `git diff --check` đạt.
- Database nguồn không bị thay đổi dữ liệu hoặc baseline. File xuất mới có SHA-256 khác marker nguồn; không chạy `db:init` trên nguồn với file mới và không tự cập nhật marker. Cần quy trình chấp nhận baseline/chuyển đổi riêng nếu đưa file mới vào lần khởi động kiểm tra nguồn sau này.
- Docker sau kiểm tra: db/api/admin/storefront/mailpit chạy healthy; migrate Exited (0). Không rebuild/restart; không chạy toàn bộ test/build ứng dụng vì chỉ xuất SQL và cập nhật tài liệu.

## Bản cuối: cấu trúc cùng dữ liệu đã nhập trên web — 22/10/2026

Theo yêu cầu làm rõ, đã thay bản chỉ cấu trúc phía trên bằng bản xuất cả dữ liệu thật vào chính `database/schema.sql`. Không thay đổi dữ liệu, tài khoản, mật khẩu hoặc baseline của nguồn.

- Gồm 45 bảng, 19 view, 74 khóa ngoại; 340 bản ghi dữ liệu/cấu hình trên 41 bảng được so sánh đầy đủ với nguồn và một baseline phục hồi. Có 3 tài khoản, 3 sản phẩm, 3 SKU, 1 đơn hàng, 10 bản ghi media; giữ nguyên mã/UUID, số tiền, lịch sử, mật khẩu đã băm và các giá trị bộ đếm hiện tại.
- Chỉ loại dữ liệu phiên đăng nhập, token reset mật khẩu và cache phản hồi idempotency; giữ cấu trúc ba bảng. Ảnh nhị phân nằm trong uploads, không nằm trong SQL.
- Đạt: import toàn bộ trong transaction vào database ngẫu nhiên riêng; so sánh cột, constraints, indexes, views, triggers, functions và toàn bộ từng dòng của 41 bảng; các bảng phiên/token/cache rỗng đúng chủ đích; bộ cài nhận import và chạy lại không nạp lại dữ liệu. Database thử đã xóa.
- `git diff --check` đạt. Không chạy suite chuẩn đang giả định schema.sql có dữ liệu nghiệp vụ rỗng; kiểm chứng lần này là phục hồi bản dữ liệu thực tế. Không build/restart; các container db/api/admin/storefront/mailpit vẫn chạy healthy, migrate Exited (0). Không chạy lại db:init trên nguồn có baseline khác.
- README và tài liệu database đã chuyển sang mô tả bản chụp có dữ liệu. Lệnh db:export-schema hiện có vẫn là lệnh chỉ xuất cấu trúc/cấu hình; không dùng lệnh đó để giữ bản dữ liệu này.

## Cột số lượng và đơn giá trên danh sách sản phẩm — 22/10/2026

- Thêm hai cột đọc tại web quản trị `/products`: tổng tồn thực tế của toàn bộ SKU và giá bán/mức giá thấp nhất–cao nhất. Dữ liệu lấy qua API client hiện có, tải đủ các trang SKU; tính bằng BigInt để giữ chính xác. Bao gồm SKU ngừng hoạt động, không lấy lượng có thể bán làm tồn thực tế và không lấy giá sau khuyến mãi làm đơn giá cấu hình.
- Có trạng thái chờ, lỗi và thử lại; chưa có SKU chỉ hiển thị sau phản hồi thành công rỗng. Nút Làm mới và cache cùng khóa biến thể cập nhật được cả hai cột. Không sửa dữ liệu, database, OpenAPI hoặc API client.
- Đạt: `pnpm --filter @halora/admin run build` (TypeScript và Vite); Vite dev trả module ProductsPage mới HTTP 200 với hai cột; API readiness HTTP 200; `git diff --check`. Vite vẫn cảnh báo bundle lớn hơn 500 kB. Chưa kiểm tra tương tác đăng nhập/hiển thị bằng trình duyệt hoặc chạy toàn bộ test backend vì thay đổi chỉ ở giao diện.
- Docker kiểm tra thực tế: admin/api/db/mailpit/storefront chạy healthy; migrate Exited (0). Không rebuild/restart Docker; bản dev đang chạy nhận source mới, bản build Docker cần quy trình cập nhật riêng nếu sử dụng cổng web Docker.

### Cập nhật Docker theo yêu cầu tiếp theo — 22/10/2026

- `docker compose build admin` đạt, gồm build API client và TypeScript/Vite của web quản trị; vẫn có cảnh báo bundle lớn hiện hữu. Đã cập nhật bằng `docker compose up -d --no-deps --wait admin`, container quản trị mới healthy.
- HTTP tại cổng 8081, bundle `/assets/index-ndxerZo2.js`, `/api/v1/ready` và `/api/v1/products?limit=1` đều trả 200. Bundle phục vụ thực tế có hai nhãn “Số lượng” và “Đơn giá”. Chưa kiểm tra giao diện sau đăng nhập bằng trình duyệt.
- API/db/storefront/Mailpit giữ nguyên container và đều healthy; migrate vẫn Exited (0). Không chạy db:init/bootstrap hoặc thay dữ liệu. `docker compose config --quiet` và `git diff --check` đạt.

## Khoảng giá biến thể trên web khách hàng — 22/10/2026

- API catalog trả thêm `discountedPriceTo`, đồng bộ OpenAPI và API client. Khoảng `discountedPriceFrom`–`discountedPriceTo` tính sau khuyến mãi PRODUCT với một đơn vị, chỉ dùng SKU ACTIVE (gồm SKU hết hàng). Giá bằng nhau hiển thị một mức, không có SKU ACTIVE trả null và hiển thị chưa có giá bán. Không thay schema/dữ liệu hoặc cách tính giao dịch.
- Thẻ sản phẩm dùng chung ở trang chủ/danh sách và chi tiết chưa chọn SKU hiển thị khoảng giá. Chọn SKU vẫn hiển thị giá/tổng dòng tương ứng số lượng hiện tại. README, kiến trúc và mapping đã cập nhật.
- Đạt: build API client, storefront và API; kiểm tra TypeScript admin; kiểm thử tích hợp `catalog price range` với response validation trên PostgreSQL 18/database ngẫu nhiên tách biệt. Bao phủ rỗng, một SKU, nhiều giá, cùng giá, giá 0, bỏ qua SKU INACTIVE, khuyến mãi làm đảo thứ tự giá và khoảng đơn vị không đổi khi xem quantity=3. Database/container thử nghiệm đã dọn; không chạy toàn bộ suite.
- Docker build API/storefront đạt và đã cập nhật bằng `up -d --no-deps --wait`, giữ nguyên môi trường API đang chạy qua override cục bộ tạm thời (đã xóa), do cấu hình `.env` host khác container hiện có. API/storefront/admin/db/Mailpit healthy; migrate Exited (0). Admin/db/Mailpit giữ nguyên container. Không chạy db:init/bootstrap.
- Trình duyệt Chrome thật tại localhost:8082 kiểm tra ba thẻ sản phẩm, trong đó SP02 hiển thị `287.100 ₫ - 319.000 ₫`; kiểm tra khoảng trên chi tiết, giá sau chọn SKU, không lỗi JavaScript và không tràn ngang ở chiều rộng 390px. Đã xem ảnh `.local/storefront-price-range.png`. Luồng kiểm tra chờ khôi phục phiên rồi điều hướng sang danh sách; lượt vào thẳng bằng trình duyệt khách mới gặp trạng thái tải kéo dài sau refresh xóa cache hiện hữu, chưa xử lý trong phạm vi giá. HTTP catalog/readiness đạt 200; bundle `index-hvSAdPOq.js`. `docker compose config --quiet` và `git diff --check` đạt.

## Popup phiếu hóa đơn bán hàng — 22/10/2026

- Danh sách hóa đơn mở Modal tại chỗ khi bấm bất kỳ ô nào trên hàng, gồm mã hóa đơn, mã đơn, số tiền, người lập, trạng thái, ngày phát hành và nút mắt. Hỗ trợ Enter/Space; đóng bằng nút X hoặc Escape, giữ nguyên route, bộ lọc và phân trang.
- Nội dung dùng InvoiceDetailContent chung với đường dẫn trực tiếp; InvoiceReceipt trình bày snapshot dạng phiếu (thông tin chứng từ, các mặt hàng, số lượng × đơn giá gốc, thành tiền, tổng tiền hàng và ghi chú), không dùng Table/Descriptions cho chi tiết. Giữ quyền xuất PDF/sửa/xóa/làm mới dòng/ghi nhận; mutation làm mới cả cache danh sách và chi tiết. Không đổi API, schema, dữ liệu hiện có hoặc quy tắc tính tiền/kho.
- Build TypeScript/Vite web quản trị đạt; Vite còn cảnh báo bundle lớn hiện hữu. Chrome thật kiểm tra đủ 7 cột, nút mắt, Enter/Space, đóng/mở, không đổi URL, không có bảng trong popup, snapshot và tổng gốc đúng; sửa ghi chú và làm mới nội dung thành công; tải file có chữ ký %PDF; ghi nhận từ popup thành POSTED và ẩn thao tác sửa. Không lỗi JavaScript. Popup không tràn ngang ở viewport 390px; trang quản trị bên dưới vẫn có giới hạn bố cục trên màn hình nhỏ hiện hữu. Đã xem ảnh .local/invoice-popup-desktop.png và .local/invoice-popup-mobile.png.
- Kiểm chứng tương tác dùng API/PostgreSQL 18 thật trên database tên ngẫu nhiên trong container riêng, tạo đơn/thu tiền/hoàn tất/lập hóa đơn theo quy trình rồi dọn toàn bộ database và container. Không thêm dữ liệu thử vào database ứng dụng. Không chạy toàn bộ suite backend vì không đổi backend.
- Docker build admin đạt; cập nhật bằng docker compose up -d --no-deps --wait admin. Admin/api/db/storefront/Mailpit healthy; migrate Exited (0). Các container còn lại giữ nguyên, không chạy db:init/bootstrap. HTTP admin và readiness cổng 8081 trả 200; bundle index-CtyXCFff.js có popup/phiếu mới. docker compose config --quiet và git diff --check đạt. README, kiến trúc và mapping đã cập nhật.

## Mobile Expo và Docker — 29/10/2026

- Liên kết mobile với dự án Expo hiện có `@springle102s-team/halora-system`, ID `a2649ff5-d8c0-456b-8ffe-2936d0392588`; EAS project:info và manifest Metro xác nhận đúng owner/slug/ID. Không chạy EAS Build/Submit hoặc phát hành Store.
- Thêm compose.mobile.yaml, Dockerfile/.dockerignore trong repo mobile và infra/scripts/start-mobile.ps1. PostgreSQL không publish cổng ra host; API tại IP Wi-Fi cổng 3000, Metro cổng 8083. Phiên Expo được bind-mount read-only, không đưa vào image/bundle. Giữ volume halora_postgres_data và halora_uploads. Bộ khởi tạo báo schema đã cài, dữ liệu giữ nguyên; không bootstrap/reset database.
- Đã chạy npm ci (777 package), mobile typecheck/lint/check:layers; build Docker API/admin/storefront/mobile; Compose config --quiet và kiểm tra cú pháp PowerShell đạt. git diff --check đạt ở hai checkout. Root/mobile README, kiến trúc và vận hành được cập nhật.
- Runtime: db/api/admin/storefront/mailpit/mobile đều healthy, migrate Exited (0). API LAN 10.227.204.84:3000/api/v1/ready trả ready. Expo trong container nhận tài khoản springle102. Manifest và bundle iOS/Android trả 200, dùng đúng IP LAN/project/API URL; bundle khoảng 6,3 MB mỗi nền tảng. API client mobile gọi đúng query Home đọc 3 sản phẩm; 3 ảnh thật SP01/SP02/SP03 trả 200 (JPEG/WebP).
- QR cục bộ tại .local/mobile-expo-qr.png trỏ exp://10.227.204.84:8083. Chưa kiểm tra trực tiếp điện thoại, đăng nhập CUSTOMER hoặc thao tác giao dịch trong lượt này; kiểm tra bundle không thay nghiệm thu thiết bị. Metro cảnh báo tải DevTools mới không thành công và dùng fallback; có thông báo patch Expo mới, chưa nâng dependencies. Môi trường chỉ chạy LAN trên máy này, không triển khai API công khai/HTTPS hoặc tạo APK/IPA.

## Kiểm tra điện thoại nhận UI cũ — 29/10/2026

Người dùng báo Android Expo Go vẫn hiện sản phẩm một cột và tab trắng, kể cả quét lại QR 8083. Đã đối chiếu SHA-256 của Home/theme giữa host và container: trùng nhau. Bundle iOS/Android của Metro có các thành phần UI mới HALORA COSMETICS, heroOrbOne, barWrap và nền #fbf7f4. Vì vậy chưa có bằng chứng lỗi copy/build source; chưa xác định chắc nguyên nhân phía thiết bị.

Đã làm mới riêng Metro bằng --clear, chuyển điểm mở Expo sang cổng 8084 để tạo địa chỉ kết nối mới; cập nhật Compose, Dockerfile, script và hướng dẫn. API 3000 và database giữ nguyên. QR mới .local/mobile-expo-8084-qr.png trỏ exp://10.227.204.84:8084. Mobile healthy, typecheck/lint đạt. Chờ xác nhận trực tiếp Android sau khi đóng Expo Go và quét QR mới; không coi kiểm tra bundle là đã nghiệm thu điện thoại.

### Bổ sung chẩn đoán mobile — 29/10/2026

Nhận lỗi runtime Android Cannot find native module ExpoCrypto. Đã thay import tạo UUID trong composition bằng uuid.v4 của Expo core; giữ chống gửi đơn lặp và SecureStore. Tái hiện lỗi file đổi trên Windows nhưng Metro không cập nhật graph: thêm mirror source/config mỗi giây vào filesystem Linux trong container. Thử comment tạm trong services.ts → Android bundle cập nhật → gỡ comment → bundle/source khôi phục, không restart Metro. Bundle hai nền tảng không còn module expo-crypto, có UI mới. Typecheck/lint/check:layers đạt; API/database không đổi. Chưa xác nhận thiết bị đã chạy bản sửa; đang kiểm tra URL/kết nối sau khi người dùng vẫn thấy lỗi cũ.

Xác nhận cuối lượt 29/10/2026: Android truy cập được status Expo 8084; người dùng xác nhận đã thấy giao diện mới sau khi Buộc dừng Expo Go, xóa cache và quét QR mới. Bundle Android không còn ExpoCrypto/expo-crypto, dùng uuid.v4. Kiểm tra tự đồng bộ source, typecheck/lint/layers và trạng thái Docker đã đạt; chưa nghiệm thu lại giao dịch native trong lượt sửa này.

## Banner trang chủ mobile từ API — 29/10/2026

Thay hero cứng của Home bằng component nhận PublicBanner qua CatalogRepository/API client chung. Dùng GET /api/v1/banners sẵn có, giữ ảnh/title/subtitle và thứ tự server; media dùng API origin, rỗng ẩn, lỗi có thử lại, refetch khi Home focus và hỗ trợ trước/sau nếu nhiều banner. Client đóng gói 1.0.1 đã có endpoint/type nên không đổi dependency/hợp đồng/schema hoặc tạo dữ liệu.

Mobile typecheck/lint/check:layers và bundle Android/iOS đạt. API client thật đọc BN01 ACTIVE Sản phẩm mới, subtitle null; ảnh LAN trả 200. Docker source-sync cập nhật component; runtime Docker giữ nguyên stack, không reset database. Chưa nghiệm thu banner trên thiết bị và các ca nhiều/rỗng/lỗi; không ghi dữ liệu thật để tạo ca thử. pnpm sandbox gặp EPERM khi tạo symlink store; đã dùng npm run build trong API client và npm checks trong mobile, không tuyên bố full monorepo typecheck đạt.

## Đổi mạng Wi-Fi / không tải lại app — 29/10/2026

Máy tính đổi IP Wi-Fi từ 10.227.204.84 sang 172.16.31.73 nhưng các container trước đó vẫn bind IP cũ. Chạy start-mobile.ps1 -LanIp 172.16.31.73 để cập nhật .local/mobile.env, EXPO_PUBLIC_API_URL và tạo lại riêng API/mobile cần đổi cấu hình; giữ database và uploads. QR mới .local/mobile-expo-172-16-31-73.png trỏ exp://172.16.31.73:8084. Stack Docker healthy, migrate Exited (0); người dùng cần mở lại bằng địa chỉ mới và cùng mạng Wi-Fi. Đây là cập nhật cấu hình LAN, không thay source nghiệp vụ hoặc dữ liệu.

## 29/10/2026 — Tìm kiếm sản phẩm trong RAM

- Đã build API client, API, admin và storefront; `pnpm typecheck` đạt toàn workspace. Mobile đạt typecheck, lint, check:layers và 3 bài product-selection.
- API client đạt 6 bài kiểm thử bộ lọc/loader/cache: tải đủ trang, lỗi/thiếu/trùng/thay đổi dữ liệu, tên/mã/SKU/thương hiệu, dấu tiếng Việt, ký tự đặc biệt, BigInt, bất biến snapshot, gộp yêu cầu đồng thời, cache mới/cũ và giữ dữ liệu khi refresh lỗi.
- Suite mới `catalog-memory.integration.test.ts`: 4/4 đạt với `HALORA_BROWSER_TEST=true` và `HALORA_MOBILE_BROWSER_TEST=true`, PostgreSQL 18 tạm ở cổng riêng 55432; mỗi lần chạy tạo database có tên ngẫu nhiên và xóa sau kiểm thử. Đã ghi nhận nhập tồn 7 qua API điều chỉnh kho, đối chiếu tổng hợp và SKU ngừng hoạt động; sản phẩm đích nằm ngoài 100 dòng đầu.
- Chrome thật kiểm tra hai web: gõ/xóa từ khóa, Enter, lọc (storefront), sắp xếp, chuyển trang không tăng số request danh sách/biến thể; Làm mới có request mới. Mất mạng khi refresh hiện thông báo giữ dữ liệu đã tải và vẫn tìm được SKU.
- App được kiểm tra màn Home thực qua Expo Web/Metro ở viewport 390×844 với API thật; nhập/Tìm/Enter/chuyển trang không gọi thêm danh sách, Làm mới có request và offline vẫn tìm trong cache. Chưa kiểm tra lần sửa này trên thiết bị Android/iOS thật.
- Ảnh kiểm chứng cục bộ (Git bỏ qua): `.local/catalog-admin.png`, `.local/catalog-storefront.png`, `.local/catalog-mobile-web.png`.
- `pnpm test` tổng: API client 6/6 đạt; backend 4 suite đạt, 2 suite lỗi (23 bài đạt, 35 lỗi, 16 bỏ qua). Suite tích hợp cũ tạo SKU01/SKU02 cố định bị trùng dữ liệu trong snapshot hiện tại. Suite schema cũ kỳ vọng dữ liệu/bộ đếm bằng 0 và tìm mẫu constraint voucher của định dạng SQL cũ; không còn khớp file schema snapshot hiện tại. Không sửa/xóa phần dữ liệu thật hay đổi schema để làm các bài này xanh.
- Lần chạy tích hợp đầu tiên với `.env.test.local` không kết nối được cổng Docker 5433. Các kiểm tra nêu trên đã chạy lại trên PostgreSQL tạm; không sửa thông tin kết nối đã lưu hoặc service PostgreSQL của máy.
- `docker compose config --quiet` đạt. Docker Desktop không chạy; chưa build/chạy container trong lượt sửa này. Không reset database nguồn hoặc xóa volume.
- Chi tiết hành vi, hợp đồng và vị trí chạy SQL: [product-memory-search.md](product-memory-search.md).

Kết thúc: `pnpm build` toàn workspace đạt; không còn database `halora_test_*` trong cluster tạm và PostgreSQL tạm đã dừng. Bộ duyệt tự động từ chối lệnh xóa đệ quy theo chính sách, nên thư mục `.local/catalog-test-1793265424089` còn trên đĩa (Git bỏ qua); không chạy vòng qua lệnh xóa này. `database/schema.sql` được xác nhận không thay đổi. `git diff --check` đạt cho cả repository chính và mobile.

## 29/10/2026 — Lệnh rebuild Docker cố định

Thêm `pnpm docker:rebuild` vào root package.json. Wrapper Node gọi Windows PowerShell qua đường dẫn hệ thống, xử lý trường hợp powershell.exe không nằm trong PATH; script UTF-8 BOM tương thích Windows PowerShell. Luôn truyền -Build, tự nhận IPv4 adapter có gateway (ưu tiên Wi-Fi, sau đó Ethernet), kiểm tra Docker Linux/phiên Expo và giữ quy trình Compose healthcheck/readiness. Giữ tham số LanIp cũ tùy chọn để tương thích.

Đã chạy `pnpm run docker:rebuild -CheckOnly`: nhận Wi-Fi 192.168.31.215, kiểm tra Docker Linux, phiên Expo và `docker compose config --quiet` đạt. CheckOnly là kiểm chứng không ghi cấu hình/không build/không đổi container. Docker hiện có sáu service running/healthy; lượt này tạo và kiểm tra lệnh, chưa chạy rebuild thật nên không khẳng định image đã cập nhật.

Đã đối chiếu trước/sau CheckOnly: nội dung hai file cấu hình cục bộ và ID container đang chạy không thay đổi. Parser PowerShell, node --check và git diff --check đạt.

## 29/10/2026 — Main–sub form quản lý hóa đơn

- Thay popup bằng danh sách bên trái và khung phiếu chi tiết bên phải. Bấm bất kỳ vị trí nào trên hàng hoặc Enter/Space để chọn; đánh dấu dòng, đưa phần chi tiết về đầu mỗi khi đổi hóa đơn. Gom thông tin danh sách thành ba cột tự xuống dòng, bỏ cuộn ngang bắt buộc 1000px. Khung chi tiết sticky và cuộn dọc riêng.
- Khi vùng nội dung ≤760px, chọn hàng chuyển sang chi tiết có nút quay lại danh sách, giữ bộ lọc/trang. Đổi lọc đưa về trang đầu; đổi lọc/trang hoặc xóa nháp bỏ lựa chọn. Dùng lại API client, trạng thái tải/lỗi/thử lại, nội dung snapshot và thao tác theo quyền của InvoiceDetailContent; giữ đường dẫn trực tiếp. Không đổi API/database/dữ liệu hay nghiệp vụ hóa đơn.
- `pnpm --filter @halora/admin run build`, `docker compose config --quiet` và `git diff --check` đạt. Vite còn cảnh báo bundle lớn. README, kiến trúc và mapping màn hình đã cập nhật.
- Docker Desktop không kết nối được Linux engine trong lượt này; chưa build/cập nhật container hoặc kiểm tra tương tác bằng trình duyệt với API thật. Không chạy suite backend vì thay đổi chỉ thuộc giao diện; build không thay thế nghiệm thu thao tác/chuyển hóa đơn và responsive trên trình duyệt.

## 29/10/2026 — Tìm kiếm nâng cao trên các danh sách quản trị

- Triển khai khung chọn trường–toán tử–giá trị chung cho 15 danh sách chính (tài khoản dùng lại trong phân quyền, hai tab kho độc lập). Nhóm AND/OR, NOT ở dòng/nhóm; bản đang soạn tách bản áp dụng, diễn giải và cảnh báo chưa áp dụng, xóa riêng hoặc xóa tất cả. AND với lọc cũ, về trang đầu khi áp dụng/xóa; hóa đơn bỏ lựa chọn. Giữ main–sub và lọc sản phẩm trong RAM.
- OpenAPI thêm advancedFilter dạng JSON string tùy chọn cho 15 GET quản trị; API client có kiểu riêng và tự tuần tự hóa. Backend chia sẻ validator/vocabulary từ package native ESM, compiler SQL chỉ dùng trường/biểu thức cho phép và bind giá trị, lọc trước count/phân trang. Kiểm soát 20 điều kiện/3 tầng/4 KiB mã hóa, ngữ nghĩa null/tiền/ngày/mã nhất quán. Unicode không phụ thuộc locale database nhờ collation builtin PostgreSQL 18. Không đổi schema.sql, response cũ, endpoint công khai, /me, báo cáo hoặc bảng con.
- Đạt `pnpm build` và `pnpm typecheck` toàn workspace; build admin được chạy lại sau thay đổi CSS cuối và đạt. Vite còn cảnh báo bundle lớn hiện hữu. `docker compose config --quiet` và `git diff --check` đạt. Không chạy lại toàn bộ suite backend cũ vì các lỗi baseline snapshot đã ghi ở mục tìm kiếm sản phẩm; không tuyên bố toàn suite đạt.
- API client: 11/11 kiểm thử đạt (5 bài mới cho toán tử, nhóm/NOT/null, ngày/Unicode, validation/giới hạn và tuần tự hóa; 6 bài bộ nhớ sản phẩm giữ xanh).
- Suite `pnpm --filter @halora/api run test:advanced-filter` với TEST_DATABASE_URL PostgreSQL 18 tạm cổng 55432 và HALORA_BROWSER_TEST=true: 7/7 đạt, không bỏ qua. Đối chiếu 500 tổ hợp trường/toán tử SQL/RAM trên 15 tài nguyên, tổng/phân trang, nhóm lồng/NOT, wildcard literal, quyền 401/403, request sai/chèn SQL, số tiền vượt Number.MAX_SAFE_INTEGER, mã 99/100 và ranh giới ngày Việt Nam. API client thực gửi request thành công.
- Dữ liệu thử nằm trong database halora_test_<UUID> ngẫu nhiên. Cài snapshot vào database trống, bootstrap tài khoản ngẫu nhiên riêng; thêm 105 loại sản phẩm kiểm tra phân trang và tạo giao dịch qua API: nhà cung cấp/liên kết SKU, ghi nhận nhập/điều chỉnh, tài khoản khách/địa chỉ, quote/đặt/xác nhận/giao/thu đủ/hoàn tất, hai hóa đơn nháp và ghi nhận. Không thêm bản ghi vào database nguồn. Database được xóa trong finally sau mỗi lượt; đối chiếu cuối không còn database thử.
- Chrome thật: validation và áp dụng/xóa trên từng danh sách, nhóm OR/NOT được tuần tự hóa đúng, hai tab kho, sản phẩm áp dụng lọc không phát sinh request danh sách, bấm hai dòng hóa đơn chuyển đúng phiếu/trạng thái và đánh dấu dòng. Không có pageerror. Đã xem ảnh `.local/advanced-search-desktop.png`, `advanced-search-narrow.png`, `advanced-search-phone.png` và `advanced-search-invoices.png`; khung lọc không tràn ngang ở 900px hoặc 390px với menu đã thu gọn. Header/layout quản trị chung vẫn có giới hạn trên điện thoại khi menu mở; không coi đây là nghiệm thu responsive toàn ứng dụng.
- Đóng gói `pnpm --filter @halora/api --config.inject-workspace-packages=true deploy --prod .local/advanced-filter-api-deploy` đạt; nạp native ESM API client từ bản deploy có validator/evaluator. Dockerfile API đã thêm bước build package và dependency graph; chưa build image hoặc cập nhật container vì Docker Desktop không kết nối Linux engine. Không reset database, bootstrap nguồn hoặc xóa volume.
- Bộ duyệt tự động chặn lệnh dọn đệ quy thư mục cluster tạm với lý do blocked by policy. Đã dừng PostgreSQL thử bằng pg_ctl; thư mục `.local/advanced-filter-test-40665b1237214c25912eed2edee791a9` còn trên đĩa và được Git bỏ qua. Không chạy cách khác để vòng qua lệnh xóa bị chặn. Bản deploy/ảnh/helper kiểm chứng cũng nằm trong .local.
- README, kiến trúc, mapping và [hướng dẫn tìm kiếm nâng cao](advanced-search.md) đã cập nhật.

## 29/10/2026 — Thay toàn bộ Báo cáo & Thống kê bằng ma trận chứng từ

- Thay sáu báo cáo cũ bằng Tổng hợp/Nhân viên/Khách hàng/Sản phẩm, đồng bộ API, API client và giao diện. Chỉ tính hóa đơn POSTED theo issuedAt, phiếu nhập POSTED theo postedAt; lợi nhuận bằng tổng thu trừ tổng chi. Tổng tiền hóa đơn giữ giá gốc chứng từ, không lấy thanh toán hoặc cộng phí giao hàng. Dashboard có service/DTO riêng và giữ hành vi cũ. Sáu GET cũ trả 404; export không nhận loại cũ, không giữ dispatcher/fallback.
- PostgreSQL tổng hợp trong snapshot READ ONLY REPEATABLE READ; tổng dòng/cột/toàn bộ không phụ thuộc trang. Khoảng ngày bao gồm hai đầu theo Asia/Ho_Chi_Minh, kỳ lịch dương, tối đa 10 năm. Gom sản phẩm nhiều SKU bằng ID, lấy tên snapshot mới nhất trong khoảng; giữ đối tượng ngừng hoạt động có phát sinh. Tiền dùng numeric/chuỗi/BigInt, bao gồm lợi nhuận âm và tổng vượt 18 chữ số.
- XLSX xuất toàn bộ kết quả (tối đa 10.000 dòng), metadata phiên bản 1, tổng có sẵn và số tiền lớn dạng chuỗi. Đọc XLSX tối đa 10 MB, kiểm tra cấu trúc ZIP/giới hạn giải nén, metadata/cột/kiểu/tổng; từ chối công thức, liên kết ngoài, macro và nội dung không hỗ trợ. Chế độ Báo cáo từ Excel chỉ ở RAM, có quay lại hệ thống; endpoint đọc file không ghi chứng từ, kho hoặc cache idempotency. PDF A4 ngang chia nhóm tối đa bốn kỳ (sản phẩm hai kỳ), lặp tên/cột/tổng/tiêu đề và số trang.
- Đạt `pnpm build`, `pnpm typecheck` toàn workspace; build API được chạy lại sau sửa PDF cuối và đạt. Vite còn cảnh báo bundle lớn hiện hữu. API client 13/13; Jest report-contract 2/2; suite `test:reports` trên PostgreSQL 18 với `HALORA_BROWSER_TEST=true` đạt 8/8, không bỏ qua. Không chạy lại toàn bộ suite backend cũ; các lỗi baseline snapshot đã ghi ở mục tìm kiếm sản phẩm vẫn nằm ngoài lần refactor này.
- Tích hợp tạo database halora_test_<UUID> ngẫu nhiên từ snapshot, bootstrap riêng và lập chứng từ qua API thật. Bao phủ ranh giới ngày Việt Nam, tháng/quý/năm/năm nhuận, nháp/hủy, tổng âm, nhiều dòng/SKU, tổng trên 18 chữ số, 25 sản phẩm/phân trang, sửa tên và ngừng hoạt động. Đối chiếu các ma trận với cùng tập chứng từ; kiểm tra quyền, route cũ, dashboard và PDF hóa đơn/phiếu nhập. Tất cả database thử đã xóa; cluster PostgreSQL tạm cổng 55433 đã dừng. Không đổi database nguồn hoặc database/schema.sql.
- Kiểm tra Excel xuất–đọc lại cả bốn loại, số tiền lớn/âm, metadata/tổng sai, công thức/liên kết ngoài, ZIP lỗi, sai đuôi, vượt 10 MB/10.000 dòng và không phát sinh ghi nghiệp vụ. Chrome thật kiểm tra bốn tab/bộ lọc, tải XLSX/PDF, mở Excel/chuyển trang/quay lại, mất mạng/thử lại; không có pageerror hoặc request endpoint báo cáo cũ.
- PDF QA bằng Poppler và pypdf: Tổng hợp ba trang, Nhân viên một trang, Sản phẩm 20 trang; không có trang trắng/chỉ chân trang. Đối chiếu đủ 25 tên snapshot qua năm nhóm kỳ, số trang, tiếng Việt, tên dài, tổng lớn; đã xem contact sheet toàn bộ và ảnh trang chi tiết. File/ảnh kiểm chứng trong `.local/reports-qa` được Git bỏ qua, không phải dữ liệu báo cáo nguồn để bàn giao nghiệp vụ.
- `docker compose config --quiet`, `git diff --check` đạt. Đã mở Docker Desktop nhưng `docker info` vẫn báo không tìm thấy pipe dockerDesktopLinuxEngine; các lệnh CLI chờ khởi động không hoàn tất và đã dừng riêng tiến trình CLI đó. Chưa build image hoặc thay container, chưa triển khai API/admin. Cần cập nhật API và admin cùng đợt sau khi Linux engine hoạt động, giữ cấu hình/volume hiện có; không reset database, bootstrap nguồn hoặc xóa volume.
- README, kiến trúc, OpenAPI, mapping và [hợp đồng ma trận báo cáo](report-matrices.md) đã cập nhật.

## 05/11/2026 — Tìm kiếm nâng cao theo biểu mẫu nghiệp vụ

- Thay trình dựng nhóm bằng biểu mẫu chung trong Drawer bên phải trên 15 danh sách quản trị; kiểm chứng hóa đơn trước. Thông tin cần tìm hiển thị theo danh mục trường, Loại trừ thu gọn và không cho thêm lặp trường. Nhãn, trợ giúp, tóm tắt, tên truy cập và lỗi không hiển thị thuật ngữ logic kỹ thuật. Tiền/ngày/trạng thái được diễn giải theo nghiệp vụ; tên thương hiệu/loại sản phẩm nhận nhiều giá trị nhập tay, không tải gợi ý giả hoặc request bổ sung.
- Compiler frontend tạo cây AdvancedFilter theo hợp đồng hiện có: nhiều tiêu chí cùng bắt buộc, nhiều lựa chọn cùng trường chấp nhận một giá trị, khoảng bao gồm hai đầu và loại mọi bản ghi khớp ít nhất một trường hợp loại trừ. Giữ dữ liệu thiếu nếu không khớp trường hợp bị loại. Giới hạn 20 điều kiện/3 tầng/4 KiB kiểm tra sau chuyển đổi. Không đổi OpenAPI, API client, backend hoặc database/schema.sql.
- Bản soạn/bản áp dụng tách riêng, đóng panel giữ bản soạn, khôi phục không đổi kết quả; xóa nâng cao và xóa toàn bộ giữ phạm vi riêng. Lỗi mở phần chứa tiêu chí sai và focus vào giá trị cần sửa. Hóa đơn phân biệt Ngày tạo/Ngày phát hành, giữ lựa chọn khi soạn và bỏ lựa chọn khi áp dụng/xóa. Hai tab kho giữ state độc lập; sản phẩm tiếp tục đánh giá trên snapshot trước phân trang.
- Đạt `pnpm --filter @halora/admin run build` (gồm TypeScript và Vite); Vite còn cảnh báo bundle lớn hiện hữu. Đạt API client 13/13. Suite `pnpm --filter @halora/api run test:advanced-filter` với PostgreSQL 18 tạm cổng 55435 và `HALORA_BROWSER_TEST=true` đạt 17/17, không bỏ qua: 9 bài compiler biểu mẫu cùng các bài SQL/API/trình duyệt. Đối chiếu 500 tổ hợp trường/phép so sánh của 15 tài nguyên và các cây sinh từ biểu mẫu; bao phủ tổng/phân trang, lọc thường mâu thuẫn, nhiều lựa chọn, khoảng một/hai đầu, tiền lớn, thứ tự mã 99/100, ranh giới ngày Việt Nam, null, loại trừ nhiều trường hợp và giới hạn đúng 20/vượt 20.
- Chrome thật kiểm tra các danh sách (cả trang phân quyền dùng lại tài khoản), hóa đơn main–sub, giữ/khôi phục bản soạn, áp dụng/xóa, lỗi trong phần Loại trừ đang thu gọn và focus đúng ô. Kiểm tra 1440×1000, 900×900, 390×844 không tràn ngang; không có pageerror, không hiện thuật ngữ kỹ thuật trong nhãn/nội dung; sản phẩm không tăng request khi áp dụng lọc. Đã xem ảnh desktop/mobile tại `.local/business-search-desktop.png`, `.local/business-search-narrow.png`, `.local/business-search-phone.png`; các ảnh/log thuộc .local được Git bỏ qua.
- Database thử có tên `halora_test_<UUID>` được tạo riêng từ snapshot và xóa trong finally; đã xác nhận còn 0 database thử trước khi dừng cluster tạm. PostgreSQL thử đã dừng, thư mục cluster còn trong .local và được Git bỏ qua. Không ghi dữ liệu kiểm thử vào database nguồn, không bootstrap nguồn, reset hoặc xóa volume.
- `docker compose config --quiet` và `git diff --check` đạt. `docker info` không kết nối được pipe dockerDesktopLinuxEngine; chưa build image hoặc cập nhật container. Không chạy toàn bộ kiểm thử backend ngoài phạm vi tìm kiếm nâng cao. README, kiến trúc, hướng dẫn và mapping màn hình/API đã cập nhật.

## 05/11/2026 — Vai trò và quyền riêng tài khoản

- Đạt build API client, build API, build quản trị; typecheck quản trị/API/storefront; 20 kiểm thử API client. Docker build API/admin từ source cuối và Compose config --quiet đạt. Có cảnh báo kích thước bundle quản trị lớn, không làm build thất bại.
- Suite `test:access` với PostgreSQL 18 riêng, `HALORA_BROWSER_TEST=true`: 8/8 đạt, không skip. Kiểm tra hợp quyền nhiều vai trò, ALLOW/DENY trên endpoint thật, no-op không tăng version/audit/thu hồi phiên (kể cả đổi thứ tự khóa JSON), refresh, legacy giữ override, CUSTOMER/FK, validation, version conflict/rollback, ADMIN toàn quyền và cạnh tranh hai ADMIN tự bỏ quyền (200/409). Trình duyệt Edge thật kiểm tra bản soạn, rời trang, đối chiếu 409, mất mạng giữ bản soạn/báo lỗi, khôi phục chỉ sửa bản soạn, cấp tài khoản từ hồ sơ và tự đổi quyền quay về đăng nhập. Không dùng mock API; mọi dữ liệu nghiệp vụ kiểm thử ở database UUID riêng đã drop.
- Đã xem ảnh bố cục 1600/1000/390px; màn hẹp chuyển danh sách/chi tiết, không tràn ngang. Shell thu gọn menu và giảm khoảng đệm ở màn nhỏ; panel chi tiết desktop cuộn riêng và nút Lưu nằm trong footer sticky. Ảnh kiểm tra lưu ở `.local/account-access-*.png`, không commit.
- `db:verify-schema` đạt: import trực tiếp, installer, đối chiếu objects/constraints/indexes/functions/views và khởi động lặp. Test chuyển đổi xác nhận checksum lạ bị từ chối, mọi bảng/counter cũ giữ fingerprint và chạy lại không đổi.
- Đã backup database nguồn Docker bằng db:backup:docker; phục hồi thành công vào database scratch rồi xóa. Baseline nguồn khớp SHA-256 của schema trước thay đổi. Dừng API/admin, chạy chuyển đổi additive riêng, so sánh fingerprint 44 bảng cũ không đổi; bảng account_permission_overrides mới rỗng. Không bootstrap, thay tài khoản/mật khẩu/vai trò hoặc sửa dữ liệu thật. schema.sql chỉ thêm 14 dòng DDL, không xóa hay xuất lại dữ liệu snapshot.
- Đã cập nhật Docker API/admin; cả hai healthy, API readiness và admin HTML HTTP 200, JS quản trị có giao diện mới. Đọc cấu hình quyền thật bằng service trong container đạt; không chỉnh quyền thật để thử. Chạy lại lệnh chuyển đổi và db:init đều báo data unchanged. db/mailpit/storefront/mobile vẫn healthy. PostgreSQL kiểm thử riêng đã dừng, không còn database halora_test_/halora_schema_ từ lượt này.
- Giới hạn hồi quy: chạy toàn bộ Jest với TEST_DATABASE_URL cho kết quả 5 suite đạt, 2 suite lỗi (25 test đạt, 35 lỗi dây chuyền, 16 skip). `integration.test.ts` dừng ở setup do SKU cố định trùng dữ liệu đã có trong schema snapshot; `schema-installation.test.ts` còn kỳ vọng mọi bảng nghiệp vụ rỗng và parser voucher cũ không khớp DDL hiện tại. Phần voucher và dữ liệu snapshot không bị thay đổi trong lượt này. Không báo toàn bộ pnpm test đã đạt. Kiểm chứng giao diện mới giới hạn ở Edge/viewport giả lập, chưa nghiệm thu thiết bị thật.

## 05/11/2026 — Sửa thao tác chọn dòng Phân quyền

- Tái hiện trước sửa: bấm ô vai trò không thay đổi accountId, không gọi API chi tiết; kiểm thử trình duyệt thất bại ở bước chờ điều hướng. Nguyên nhân Table chỉ có handler trên nút mã/tên đăng nhập, chưa có onRow.
- Sửa onRow để bấm mọi ô mở cùng tài khoản, hỗ trợ Enter/Space khi focus dòng, aria-selected/aria-controls, con trỏ và viền focus. Nút mã/tên đăng nhập ngăn lan sự kiện; chọn lại dòng hiện tại không tạo điều hướng lặp. Luồng bảo vệ bản soạn chưa lưu giữ nguyên.
- Sau sửa: suite test:access cùng Edge thật và PostgreSQL 18 riêng đạt 8/8, không skip; kiểm tra bấm ô vai trò, email, Enter/Space, dòng đang chọn và các luồng lưu/409/mất mạng trên bố cục 1600/1000/390px. Build quản trị và git diff --check đạt. Không đổi API/schema hoặc dữ liệu nguồn.
- Đã build/cập nhật riêng Docker admin; container healthy, JS phục vụ có hướng dẫn chọn dòng và xử lý bàn phím. Database kiểm thử UUID đã drop; PostgreSQL kiểm thử riêng được dừng. Kiểm thử ở Edge giả lập viewport, chưa xác nhận trực tiếp trên trình duyệt người dùng.

## 05/11/2026 — Đủ toán tử giá trên web khách hàng và app

- API client 1.0.4 có gt/lt/gte/lte/eq/ne, priceOperator/priceValue, helper chuyển chế độ và chip giá; vẫn nhận URL minPrice/maxPrice cũ. Validator từ chối thiếu giá, sai/lặp toán tử, giá âm/thập phân/quá 18 chữ số hoặc trộn hai dạng điều kiện. Evaluator BigInt và gợi ý giá dùng cùng SKU ACTIVE với cờ còn hàng, trước phân trang. ≠ là tồn tại một SKU khác mức giá. Không thay SQL/schema hoặc wire payload API.
- API client test đạt 24/24: sáu toán tử, biên bằng/khác, giá 0, 18 chữ số và vượt Number.MAX_SAFE_INTEGER, SKU nhiều mức giá/tồn khác nhau, rỗng SKU, URL/legacy/chip và không sửa snapshot. Build storefront, typecheck API/admin đạt. Mobile typecheck/lint/check:layers đạt, không lỗi/warning lint mới; 5 test thuần mobile đạt (Node có cảnh báo module type đã tồn tại).
- Suite customer-product-search.integration.mts với TEST_DATABASE_URL và cả HALORA_BROWSER_TEST/HALORA_MOBILE_BROWSER_TEST=true đạt 6/6, không skip. Dữ liệu thật đi qua NestJS/PostgreSQL 18 riêng có UUID, được drop trong finally. Kiểm tra public metadata, giá sau ưu đãi, sáu toán tử, cùng SKU còn hàng, URL và draft/error/khôi phục/xóa chip; bảy lựa chọn radio ở app và select ở web. Kiểm tra 15 màn admin không có tìm kiếm nâng cao. Chọn điều kiện không tạo thêm request API danh sách. Không dùng mock API.
- Đã xem ảnh web 1440/390px và app Expo Web 390px; giữ footer, trường một/hai giá theo chế độ, không tràn ngang. Ảnh tại .local/price-operators-*.png. Sửa trạng thái aria-checked cho checkbox/radio của app để trạng thái web/trợ năng khớp biểu mẫu native.
- Đã đóng gói vendor/halora-api-client-1.0.4.tgz, đối chiếu SHA-512 khớp package-lock, cập nhật repository mobile riêng. Build/cập nhật Docker storefront và mobile; cả hai healthy, storefront HTTP 200 và JS phục vụ có lựa chọn mới. Metro trả bundle Android/iOS HTTP 200 với helper/evaluator mới và client 1.0.4. API/admin/db/mailpit giữ healthy. Không chạy migration, bootstrap hoặc đổi dữ liệu nguồn trong lượt này.
- PostgreSQL kiểm thử riêng đã dừng; kiểm tra không còn database halora_test_/halora_schema_ của lượt chạy. Chỉ kiểm tra app bằng Expo Web và đóng gói Android/iOS, chưa thao tác trực tiếp trên điện thoại; không tạo APK/IPA. Không chạy lại toàn bộ Jest/monorepo test trong lượt này; giới hạn hồi quy cũ ở phần phân quyền phía trên vẫn được ghi nhận riêng.
## 05/11/2026 — Thanh trượt giá cần so sánh

- Web khách hàng và app đồng bộ hai chiều giữa thanh trượt và ô giá chỉnh sửa được; cập nhật khi đang kéo, chọn 0, mở rộng miền khi nhập giá lớn và giữ miền trong lần kéo. Dùng BigInt cho số tiền tới 18 chữ số; miền lấy từ snapshot sản phẩm thực. Không đổi API/schema/dữ liệu nguồn.
- API client 1.0.5 đạt 28/28 test. Bộ tích hợp PostgreSQL 18/Edge/Expo Web đạt 6/6, không skip, gồm kéo chuột và xác nhận ô giá cập nhật trước khi nhả chuột. Mobile typecheck/lint/check:layers đạt. Build Docker storefront/mobile đạt; đã xem ảnh 390px, không tràn ngang.
- Đã cập nhật Docker storefront/mobile, tất cả sáu container Halora healthy. Storefront HTTP 200 có thanh trượt; Metro Android/iOS HTTP 200 chứa slider và client 1.0.5. Vendor SHA-512 khớp lockfile, native slider 5.2.1.
- Database kiểm thử ngẫu nhiên đã xóa, PostgreSQL kiểm thử riêng đã dừng. Chưa thao tác trên điện thoại thật hoặc phát hành APK/IPA; không chạy lại toàn bộ Jest/monorepo test trong lượt này.
## 05/11/2026 — Hiện thanh trượt ở Trong khoảng mặc định

Nguyên nhân chưa thấy: phiên bản đầu chỉ hiển thị slider cho phép so sánh đơn. Đã bổ sung hai slider có nhãn riêng ngay dưới ô minPrice/maxPrice trên cả web và app, vẫn đồng bộ hai chiều và giữ validation khoảng giá. Tích hợp database riêng/Edge/Expo Web đạt 6/6 không skip, xác nhận mặc định có hai slider, nhập tay cập nhật núm và kéo cập nhật ô. Mobile typecheck/lint/check:layers đạt; Docker storefront/mobile build và cập nhật healthy. Database kiểm thử đã xóa, cluster kiểm thử đã dừng; không thay API/schema/dữ liệu nguồn. Chưa kiểm tra trực tiếp trên điện thoại thật.
