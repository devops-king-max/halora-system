# Halora — hướng dẫn phát triển

## Bối cảnh và phạm vi

Halora là hệ thống bán mỹ phẩm gồm web quản trị, web khách hàng và một backend dùng chung. Hệ thống có 12 nhóm chức năng: tài khoản và phân quyền, khách hàng, loại sản phẩm, sản phẩm và biến thể, giỏ hàng, đơn hàng, khuyến mãi, hóa đơn, nhân viên, nhập hàng, nhà cung cấp và báo cáo.

Phiên bản đầu quản lý một kho theo biến thể/SKU; thanh toán COD hoặc chuyển khoản được nhân viên đối soát; giao hàng cập nhật thủ công. Hóa đơn chỉ lập từ đơn hàng. Web khách hàng responsive là nền tảng nghiệm thu hiện tại.

Hiện repository đã hoàn thành triển khai:
- Web quản trị (`frontend/admin`): React 18, Vite 6, Ant Design 5, React Router 6, TanStack Query, React Hook Form, Zod.
- Web khách hàng (`frontend/storefront`): React, Vite, React Router, TanStack Query, React Hook Form, Zod; cookie HttpOnly cho CUSTOMER.
- Package API client dùng chung (`packages/api-client`): TypeScript, native ESM, xử lý token refresh và Idempotency-Key.
- Hợp đồng OpenAPI 3.0.3 (`docs/api/openapi.yaml`) và tài liệu bàn giao (`docs/handoff/`).
- Backend NestJS 11, Node.js 24, PostgreSQL 18; migration và bản xuất schema; Docker cho database, migration, API, web và Mailpit.

Backend đã triển khai theo hợp đồng OpenAPI. Giữ cấu trúc giao diện Antigravity và điều chỉnh tích hợp cùng API client khi cần.

## Công nghệ và cấu trúc workspace

- TypeScript cho toàn bộ mã nguồn ứng dụng; pnpm workspace và lockfile được commit vào repository.
- `frontend/admin`: React, Vite, Ant Design, React Router, TanStack Query, React Hook Form và Zod.
- `frontend/storefront`: web khách hàng responsive, React/Vite, dùng API client chung.
- `backend/api`: NestJS trên Node.js 24; controller xử lý HTTP, service xử lý nghiệp vụ, lớp `core/db.ts` truy cập SQL bằng `pg`, tham số hóa và quản lý transaction.
- `packages/api-client`: kiểu dữ liệu và API client dùng chung cho web/app.
- `database/schema.sql`: file SQL duy nhất, chứa toàn bộ cấu trúc và quyền/vai trò hệ thống; `pnpm db:init` cài một lần trong transaction, lưu SHA-256 tại `pgmigrations`. Không tạo lại migration/seed SQL riêng khi chưa được yêu cầu.
- `docs/api/openapi.yaml`: hợp đồng tích hợp chính thức.
- `docs/handoff`: mapping màn hình/API và tài liệu bàn giao frontend.
- `infra`: Dockerfile, Nginx và script chuẩn bị cấu hình cục bộ.

## Thuật ngữ và giao diện

- Dùng cụm **loại sản phẩm** cho nội dung tiếng Việt. Tên kỹ thuật `categories` và `categoryId` được giữ trong API/database.
- Giao diện, nhãn trạng thái và thông báo người dùng bằng tiếng Việt.
- Mã nghiệp vụ dùng tiền tố và số thứ tự tối thiểu hai chữ số: TK01, NV01, KH01, LSP01, TH01, SP01, SKU01, NCC01, KM01, VC01, DH01, PN01, HD01, DC01. Không dùng DEMO hoặc dấu gạch nối trong mã. UUID là khóa liên kết nội bộ; hiển thị code/SKU trên giao diện. Bộ đếm độc lập cho mỗi tiền tố, không cắt số khi vượt 99.
- Ngoại lệ mã voucher theo yêu cầu 20/10/2026: được tự đặt như BEAUTY01, SALE10, WELCOME hoặc SALE-10, không bắt buộc VC hay hậu tố số. Trim, chuẩn hóa hoa, 1–255 ký tự, unique không phân biệt hoa/thường. Chỉ mã tự động tiếp tục dùng VC01, VC02…; mã đã cấp vẫn không sửa.
- Hiển thị tiền VND, ngày giờ theo `Asia/Ho_Chi_Minh`. API truyền ngày giờ ISO 8601.
- Dữ liệu được nạp theo yêu cầu để test không gắn nhãn `(mẫu)`, `[Mẫu]`, chữ mẫu hoặc hậu tố Demo trong nội dung hiển thị. Áp dụng cho mọi nhóm dữ liệu và các tên/ghi chú snapshot trên giao dịch; không thay username, email, mã nghiệp vụ hoặc giá trị tài chính để đổi nhãn.

## Không sử dụng dữ liệu nghiệp vụ giả

- Theo yêu cầu mới ngày 18/10/2026, đã xóa bộ seed và các SQL cũ, chỉ giữ `database/schema.sql`. Không tự nạp lại dữ liệu nghiệp vụ, tạo admin hoặc dùng mật khẩu mặc định sau dọn database. Bootstrap là lệnh riêng do người vận hành chạy.

- Ngoại lệ theo yêu cầu trực tiếp ngày 22/10/2026: `database/schema.sql` hiện lưu cấu trúc cùng dữ liệu thật đã nhập trên web để phục hồi vào database trống, gồm tài khoản với mật khẩu đã băm và các bộ đếm giữ giá trị hiện tại. Không tự xóa phần dữ liệu này khi làm tài liệu hoặc coi đây là seed giả. Không kèm phiên đăng nhập, token reset hay cache idempotency; tệp ảnh nằm riêng trong uploads. Không áp bản chụp lên database nguồn đang có dữ liệu. Lệnh `db:export-schema` thông thường chỉ xuất cấu trúc/cấu hình nên sẽ làm mất phần dữ liệu trong file nếu được chạy lại.

- Không tạo mock API, Faker, fixture, mảng nghiệp vụ hardcode hoặc kết quả thao tác thành công giả để lấp giao diện.
- Không dùng localStorage, AsyncStorage hoặc file JSON làm database nghiệp vụ.
- Chỉ hiển thị danh sách rỗng khi API trả thành công với dữ liệu rỗng. Khi chưa kết nối được API, hiển thị lỗi kết nối và hành động thử lại.
- Không thay số liệu chưa tải được bằng 0, ảnh sản phẩm giả hoặc biểu đồ mẫu.
- Có thể khai báo tĩnh menu, nhãn enum, cấu hình giao diện và các giá trị quy ước.
- Không tự thêm seed nghiệp vụ khi khởi động. SQL khởi tạo chỉ thêm quyền/vai trò hệ thống và bộ đếm từ 0. Dữ liệu kiểm thử chỉ tồn tại trong database tách biệt có tên ngẫu nhiên và bị xóa sau kiểm thử; không dùng để lấp giao diện.

## Hợp đồng API và tích hợp frontend

- Web/app dùng chung API client; component không truy cập PostgreSQL hoặc tự gọi HTTP ngoài lớp client.
- Prefix API là `/api/v1`. Endpoint khách hàng dùng `/me`, endpoint quản trị dùng `/admin`; xác thực khách hàng và nhân viên tách riêng.
- JSON dùng `camelCase`; ID là UUID string; tiền là chuỗi số nguyên VND; số lượng là số nguyên; enum trạng thái dùng chữ hoa.
- Giữ đúng tên endpoint, biến và trường đã được thống nhất. Các trường tiền gồm `subtotalAmount`, `productDiscountAmount`, `orderDiscountAmount`, `voucherDiscountAmount`, `shippingFee`, `totalAmount`.
- Hợp đồng đã thống nhất được ghi trong OpenAPI; types của API client được duy trì đồng bộ. Backend kiểm tra đủ handler cho mọi operation khi khởi động.
- Mọi thay đổi hợp đồng phải cập nhật OpenAPI, API client, các bên sử dụng và tài liệu mapping màn hình/API trong cùng thay đổi.
- Backend quyết định quyền truy cập, quyền sở hữu dữ liệu, giá, khuyến mãi, phí giao hàng, tiền thu/hoàn và tồn kho. Frontend gửi yêu cầu và hiển thị kết quả.
- Khuyến mãi: mỗi chương trình bắt buộc chọn duy nhất một `type`: PRODUCT, ORDER hoặc VOUCHER. Chỉ đổi loại khi chưa có điều kiện, chưa từng dùng và chưa kết thúc; backend và khóa ngoại PostgreSQL chặn cấu hình sai loại. Giữ bốn bảng cấu hình chương trình/sản phẩm/hóa đơn/voucher; mã điều kiện KMSP01/KMHD01. Đơn hàng vẫn kết hợp các chương trình khác nhau: chọn một ưu đãi sản phẩm tốt nhất mỗi dòng, một ưu đãi hóa đơn tốt nhất, rồi tối đa một voucher; không giảm phí giao hàng. Snapshot trên đơn cũ bất biến khi sửa cấu hình cho đơn mới. Sổ `promotion_usage` bảo vệ cấu hình từng dùng khỏi bị xóa, kể cả khi đơn chờ được sửa bỏ ưu đãi hoặc điều kiện được migration tách sang chương trình riêng. Voucher HELD khi đặt, USED khi xác nhận, RELEASED khi hủy hợp lệ; khóa và Idempotency-Key chống vượt hoặc tính lặp lượt. Giới hạn/trần bằng 0 khác null.
- Sản phẩm/thương hiệu dùng `thumbnailMediaId` và `thumbnailUrl` cho ảnh đại diện. Upload qua API client `/admin/media`, lưu bằng PUT `/admin/products/{id}/thumbnail` hoặc `/admin/brands/{id}/thumbnail` với mediaId/version; CRUD input hỗ trợ thumbnailMediaId tùy chọn. Không tự nhập URL ngoài, không tạo ảnh giả; giữ file trong volume uploads. Ảnh đại diện sản phẩm đồng bộ với danh sách/app và cart/quote; không đổi snapshot giao dịch cũ.
- Refresh token cả web quản trị và khách hàng dùng cookie HttpOnly riêng biệt; transport TOKEN trong API chỉ giữ tương thích với máy khách cũ. CUSTOMER web gửi sessionTransport COOKIE, không nhận refresh token trong JSON. Không lưu refresh token trong localStorage.
- Chỉ cập nhật trạng thái thành công sau phản hồi API thành công. Xử lý lỗi validation, thiếu quyền, xung đột version và lỗi mạng rõ ràng.

## Quy tắc nghiệp vụ phải bảo toàn

- Giỏ hàng và đơn chờ xác nhận chưa giữ kho. Xác nhận đơn mới xuất kho; hủy hợp lệ hoàn kho đúng một lần.
- Phiếu nhập chỉ cộng kho khi ghi nhận. Không chỉnh tồn qua form/API cập nhật sản phẩm hoặc biến thể.
- Cập nhật số dư kho và bút toán lịch sử trong cùng transaction. Chống ghi nhận lặp khi xác nhận chứng từ, thanh toán và hoàn tiền bằng `Idempotency-Key`.
- Lập hóa đơn không tác động kho. Tổng hóa đơn là tổng dòng hàng theo đơn giá gốc đã chốt; giảm giá cấp đơn, phí giao hàng và tổng phải trả được theo dõi tại đơn hàng.
- Lưu snapshot tên hàng, biến thể, giá, ưu đãi và địa chỉ trên giao dịch; sửa hồ sơ hay sản phẩm không được làm đổi lịch sử.
- Không sửa/xóa trực tiếp chứng từ đã ghi nhận. Dữ liệu đã được tham chiếu cần ngừng hoạt động, hủy hoặc điều chỉnh theo quy trình.
- Vai trò mặc định: quản trị viên, bán hàng, kho, kế toán và khách hàng. Backend kiểm tra cả quyền thao tác và quyền sở hữu.
- Cập nhật 08/11/2026: mỗi tài khoản STAFF chỉ có đúng một vai trò cố định, không có quyền riêng (API từ chối nhiều vai trò hoặc permissionOverrides; dữ liệu cũ bị bỏ qua). Phần mô tả bên dưới là thiết kế gốc ngày 05/11/2026 và được thu hẹp theo quy tắc này.
- Theo yêu cầu ngày 05/11/2026, phân quyền tập trung tại `/roles`: tài khoản STAFF nhận nhiều vai trò cố định cùng quyền riêng Kế thừa/Cho phép/Chặn. Quyền hiệu lực là hợp quyền vai trò và ALLOW, trừ DENY; ADMIN luôn toàn quyền và không lưu quyền riêng. Chỉ ADMIN chỉnh phân quyền bằng `PUT /admin/accounts/{id}/access` với version tài khoản. Hai endpoint gán vai trò cũ giữ tương thích, không xóa quyền riêng trừ khi cấp ADMIN. Không có API/giao diện sửa bộ quyền vai trò. CUSTOMER luôn là khách hàng. Đổi cấu hình thực sự phải thu hồi phiên, ghi audit và giữ ít nhất một ADMIN hoạt động; lưu không đổi không tăng version hay thu hồi phiên. Thêm bảng account_permission_overrides trong schema.sql; chuyển đổi database hiện hữu bằng lệnh riêng db:upgrade-account-access, không chạy khi khởi động.

## Database và bảo mật

- Chỉ giữ một SQL chính thức: `database/schema.sql`. Bộ khởi tạo từ chối database có baseline khác hoặc nguồn đổi; không tự áp lại toàn bộ schema/xóa dữ liệu. Thay đổi database đang sử dụng cần quy trình chuyển đổi được phép riêng, không reset trong khởi động.
- Dùng khóa ngoại, unique và check phù hợp; không dùng CHECK liên bảng để tính tổng chứng từ.
- Không lưu mật khẩu dạng rõ; backend dùng băm mật khẩu và hash refresh token theo đặc tả.
- Không commit `.env`, mật khẩu, token, dump database hoặc thông tin nhạy cảm. `.env.example` chỉ chứa giá trị mẫu.
- Không in cấu hình Compose đã nội suy hoặc biến môi trường chứa secret vào log/báo cáo. Dùng `docker compose config --quiet` để kiểm tra.
- `.local/bootstrap-admin.env` là thông tin quản trị cục bộ, được Git và Docker build context bỏ qua. Bootstrap là lệnh riêng; không tự đổi mật khẩu tài khoản đã tồn tại.
- Không reset database, chạy migration hủy dữ liệu hoặc xóa volume trong quy trình khởi động thông thường. Không dùng `docker compose down --volumes` như bước xử lý lỗi mặc định.

## Lệnh kiểm chứng và vận hành hiện tại

- Cài đặt monorepo: `pnpm install`
- Build package API client: `pnpm --filter @halora/api-client run build`
- Typecheck và build Web Quản trị: `pnpm --filter @halora/admin run build`
- Typecheck Web Khách hàng: `pnpm --filter @halora/storefront run typecheck`
- Khởi động Web Quản trị: `pnpm --filter @halora/admin run dev`
- Khởi động Web Khách hàng: `pnpm dev:storefront`; build: `pnpm --filter @halora/storefront build`.
- Chuẩn bị cấu hình và thông tin quản trị ngẫu nhiên nếu chưa có: `pnpm setup:local` (không ghi đè file đã có).
- Khởi động bản build: `docker compose up --build -d`; development: `docker compose -f compose.yaml -f compose.dev.yaml up --build -d`.
- Chỉ chạy hạ tầng cho code chạy host: `docker compose -f compose.yaml -f compose.dev.yaml up -d db mailpit`.
- Khởi tạo: `pnpm db:init` (`db:migrate` là bí danh tương thích); tạo quản trị: `pnpm db:bootstrap` hoặc `pnpm db:bootstrap:docker`.
- Build server/web/client: `pnpm build`; kiểm tra kiểu: `pnpm typecheck`; lint hiện là TypeScript: `pnpm lint`.
- Kiểm thử: `pnpm test`; tích hợp cần `TEST_DATABASE_URL` trên PostgreSQL 18 cho phép tạo database riêng. `HALORA_BROWSER_TEST=true` bật trình duyệt thật; `MAILPIT_TEST_URL` bật kiểm tra SMTP thật.
- Đối chiếu schema: `pnpm db:verify-schema`; xuất schema: `pnpm db:export-schema` trên database nguồn đã kiểm tra; bản xuất không chứa dữ liệu nghiệp vụ.
- Backup: `pnpm db:backup:docker`; thử restore riêng: `pnpm db:restore-check:docker <đường-dẫn-tuyệt-đối-file.dump>`.
- Kiểm tra cấu hình Docker: `docker compose config --quiet`
- Dừng Docker: `docker compose stop`

Khi bàn giao, cập nhật README và tài liệu kiến trúc; ghi rõ kiểm tra đã chạy, trạng thái Docker và giới hạn môi trường. Không tuyên bố container đã chạy nếu chỉ kiểm tra TypeScript/cấu hình.
