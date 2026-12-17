# Backend và tích hợp Halora

## Tìm kiếm nâng cao danh sách quản trị

15 GET danh sách chính nhận advancedFilter JSON tùy chọn qua hợp đồng OpenAPI. API client dùng kiểu AdminAdvancedQuery riêng cho quản trị và tự tuần tự hóa cây điều kiện; endpoint công khai, /me và bảng con không nhận query mới. Backend phụ thuộc workspace @halora/api-client để dùng cùng danh mục trường/validator, nạp native ESM bằng dynamic import; cần build package trước API (Dockerfile đã bổ sung). Compiler tại core/advanced-filter.ts chỉ dùng biểu thức SQL do server kiểm soát, gắn tham số cho mọi giá trị; CatalogService ghép AND ngoài các nhóm của người dùng và dùng cùng WHERE cho count/phân trang. Các trường tập hợp/tính toán có biểu thức riêng. Phép lowercase Unicode dùng builtin pg_unicode_fast của PostgreSQL 18, không cần extension hoặc thay schema. Chi tiết và kiểm chứng: [advanced-search.md](../handoff/advanced-search.md).

Tổng quan kiến trúc code hiện tại tại [system.md](system.md); đặc tả yêu cầu và ma trận nghiệm thu tại [README — SRS](../../README.md). Backend là một ứng dụng NestJS monolith phân tầng Controller–Service–Database, với một AppModule và route registry chung. Các thư mục nghiệp vụ hiện chưa tách thành NestJS module độc lập hoặc Repository riêng.

## Sắp xếp mã hiển thị trên bảng quản trị

Frontend gửi `sortOrder=asc` và `sortBy=code`, `sku`, `orderCode`, `invoiceCode`, `receiptCode` hoặc `adjustmentCode` theo loại bảng. `CrudService.list` (`core/crud.ts`) kiểm tra tên cột bằng danh sách cho phép, so sánh tiền tố và phần số cuối bằng PostgreSQL `numeric`, rồi dùng mã đầy đủ và UUID làm khóa phụ ổn định trước `LIMIT/OFFSET` (tồn kho dùng `variant_id`). Không sắp xếp riêng dữ liệu của từng trang trong trình duyệt. SP99/SKU99 đứng trước SP100/SKU100; không đổi khóa UUID hay mã nghiệp vụ đã lưu. API mặc định và các yêu cầu sắp xếp theo thời gian/giá/tên vẫn được giữ. Hợp đồng bổ sung `code` cho tài khoản, tham số sắp xếp cho bảng biến thể sản phẩm/cung ứng, đơn của khách và phiếu điều chỉnh. API client tiếp tục truyền các trường `ListQuery` hiện có.

API NestJS dùng PostgreSQL thật, theo `docs/api/openapi.yaml` và `packages/api-client`. Tên trường, endpoint và enum giữ đúng hợp đồng. Không có mock API hoặc dữ liệu nghiệp vụ tự tạo khi khởi động.

Ngoài Compose, `npm run dev` tại root build API client rồi chạy song song API (tsx watch), admin (Vite 5173) và storefront (Vite 5174) trên máy. Lệnh dùng pnpm workspace hiện có, không tự khởi động Docker/migrate/bootstrap hoặc chuyển dữ liệu. API nạp `.env` tại root; `DATABASE_URL` ưu tiên hơn các biến PostgreSQL rời. PostgreSQL và SMTP phải được cung cấp riêng; ảnh trên host mặc định ở `.local/uploads` hoặc `UPLOAD_DIR`. Hướng dẫn cấu hình Windows và giới hạn dữ liệu/ảnh Docker nằm trong README.

Web khách hàng `frontend/storefront` đã được triển khai theo [customer-web-migration.md](customer-web-migration.md) (17/10/2026), dùng lại backend/database và API client. CUSTOMER login/refresh/logout chấp nhận body `sessionTransport: COOKIE` để dùng cookie HttpOnly `haloraCustomerRefresh`, path `/api/v1/auth/customer`; response không có refreshToken. TOKEN phục vụ máy khách native/tương thích cũ, response có refreshToken. Mobile Expo trong `halora-mobile` dùng TOKEN với refresh token trong SecureStore, access token trong bộ nhớ. Cookie login/refresh/logout kiểm tra Origin/Fetch Metadata; không thay cookie STAFF. Web dùng access token trong bộ nhớ, Web Locks điều phối nhiều tab và BroadcastChannel đồng bộ đổi tài khoản/đăng xuất. Docker dùng `STOREFRONT_ORIGIN` cho CORS và reset URL; API trên host dùng `CUSTOMER_RESET_URL` mặc định URL web cổng 5174. Không thay schema hoặc nghiệp vụ kho/đơn hàng.

`compose.mobile.yaml` bổ sung API tại IP LAN và service `mobile` trong profile `mobile`. Container mobile chạy Metro trên cổng 8084, phát URL theo IP máy host; cấu hình API được truyền bằng `EXPO_PUBLIC_API_URL`. Điện thoại → API → PostgreSQL trong mạng Docker; ứng dụng không nhận thông tin kết nối database. Phiên Expo CLI trên host chỉ được bind-mount read-only vào container, không đưa vào image hoặc bundle. `infra/scripts/start-mobile.ps1` kiểm tra IP/phiên, ghi cấu hình cục bộ trong `.local/mobile.env`, cập nhật riêng API URL của mobile và chờ healthcheck/readiness. Named volume hiện có được giữ nguyên; không publish PostgreSQL, không bootstrap tài khoản hoặc reset database. Chi tiết tại [mobile Docker](../../halora-mobile/docs/docker.md).

Origin tin cậy lấy từ `CORS_ORIGINS` và `STOREFRONT_ORIGIN`; so khớp đầy đủ giao thức, tên máy và cổng trước khi kiểm tra mật khẩu ở luồng cookie. Origin Docker storefront mặc định là `http://localhost:8082`, development là `http://localhost:5174`. `.env` cũ có thể ghi đè mặc định Compose; sau khi sửa cần tạo lại container API để nhận biến môi trường mới. Hướng dẫn xử lý HTTP 403 «Nguồn yêu cầu không được phép» nằm trong [vận hành](../handoff/operations.md). Không thay đổi hợp đồng API hoặc bỏ kiểm tra nguồn để sửa cấu hình này.

## Cấp tài khoản theo loại tài khoản đích

`POST /admin/accounts` trong `AccountsService` kiểm tra quyền theo `realm` đích: mọi STAFF đang hoạt động, gồm cả nhân viên chưa có vai trò, được tạo CUSTOMER; STAFF đích luôn yêu cầu ADMIN, cả hồ sơ mới lẫn nhân viên có sẵn. Controller xác thực STAFF/hồ sơ hoạt động trước khi handler chạy; không dùng quyền `employees.createAccount` làm điều kiện chung cho endpoint này. Endpoint cũ `POST /admin/employees/{id}/account` vẫn giữ quyền đó và kiểm tra ADMIN. Không cấp thêm quyền đọc tài khoản/nhân viên, đổi trạng thái hoặc gán vai trò.

`CreateAccountInput` phân biệt CUSTOMER/STAFF; frontend/API client có kiểu union cho hồ sơ mới hoặc nhân viên có sẵn. Backend kiểm tra các trường hồ sơ theo chế độ, chặn trộn CUSTOMER với liên kết/vai trò nhân viên, băm mật khẩu Argon2id và lưu tài khoản/hồ sơ/vai trò/giỏ hàng/audit trong transaction của controller. Cấp cho nhân viên có sẵn khóa hàng `FOR UPDATE`, chỉ cho hồ sơ ACTIVE chưa có `accountId`; không đổi nội dung hồ sơ hoặc tài khoản đã tồn tại. Nếu gửi `roleIds`, backend kiểm tra rồi đặt đúng các vai trò nhân viên; nếu bỏ qua thì giữ vai trò cũ. Unique theo realm bảo vệ username/email, lỗi hoặc cạnh tranh không để tài khoản/hồ sơ dở dang. Response chỉ dùng `api_accounts`, không chứa mật khẩu, hash hoặc phiên đăng nhập. Không thêm permission, thay schema hoặc chạy lại bootstrap.

Menu Tài khoản hiện cho mọi STAFF. `AccountsPage` chỉ tải danh sách tài khoản/vai trò khi người dùng có quyền tương ứng; người không có `accounts.read` chỉ nhận màn hình cấp khách hàng, `/roles` trả trạng thái không có quyền trên UI. Modal của nhân viên khóa loại CUSTOMER, không tải danh sách nhân viên/vai trò và chỉ dựng payload khách hàng; backend vẫn tự chặn request giả mạo STAFF hoặc thêm roleIds/employeeId.

Form cấp tài khoản tại `/accounts` luôn tạo hồ sơ mới kèm tài khoản: chọn loại rồi nhập họ tên/điện thoại, chọn vai trò nếu là nhân viên. Đã bỏ lựa chọn Hồ sơ nhân viên, nhánh chọn hồ sơ có sẵn và truy vấn danh sách nhân viên trong modal. Backend/API client vẫn giữ khả năng liên kết hồ sơ có sẵn để tương thích; form này không gửi `employeeId`. Quyền STAFF/CUSTOMER giữ theo chính sách ở trên.

## Luồng xử lý

Phiếu nhập bắt buộc nhà cung cấp đang hoạt động và liên kết cung ứng đang hoạt động cho từng SKU. UI đợi chọn nhà cung cấp rồi gọi API client `suppliers.listVariants`, tải đủ các trang, lọc ACTIVE và tìm kiếm theo SKU/biến thể/sản phẩm tại client; không dùng toàn bộ số dư kho để chọn hàng nhập. Cache tách theo nhà cung cấp; đổi nhà cung cấp bỏ variantId, giữ số lượng; giá báo được lấy theo SKU mới. Link quản lý SKU mở tab mới, nút làm mới tải lại liên kết mà không mất form. Thiếu dữ liệu/thiếu liên kết/ngừng cung ứng trả 400 VALIDATION_ERROR với fieldErrors `supplierId` hoặc `items.{index}.variantId`, không trả 404 chung. Kiểm tra trước ghi chứng từ; lỗi PATCH giữ bản nháp cũ, không đổi kho. Không tự liên kết hay sửa schema/quyền.

Ô chọn SKU dùng chung trên Admin lấy `variantId`, `sku`, `variantName`, `productName` từ API tồn kho hiện hữu. Nhãn được chọn ưu tiên `SKU · tên biến thể`; dropdown có dòng tên sản phẩm riêng và cho xuống dòng để tránh tên sản phẩm dài che mất biến thể. Tìm kiếm vẫn theo mã SKU, tên biến thể hoặc sản phẩm. Phiếu nhập có nhãn riêng biến thể/số lượng/giá báo chỉ đọc; CSS giới hạn trong `.goods-receipt-item-row` căn trên và đồng bộ chiều cao. Dòng request chỉ gửi `variantId`/`quantity`; backend lấy giá báo theo liên kết cung ứng, không thay schema hoặc thời điểm ghi kho.

Giá và tồn kho vẫn thuộc SKU, kể cả sản phẩm không có lựa chọn biến thể. `POST /admin/products` nhận `ProductCreateInput` với `initialVariant` tùy chọn gồm `salePrice`, `referenceCostPrice?`, `lowStockThreshold?`. Khi có trường này, catalog tạo sản phẩm, một SKU lấy tên/trạng thái sản phẩm, số dư kho 0 và audit trong cùng transaction của request; lỗi ở bất kỳ bước nào rollback toàn bộ. Giá vốn bỏ trống thành null, ngưỡng mặc định 5, giữ nguyên giá/ngưỡng bằng 0. Khi không có `initialVariant`, API giữ luồng tạo sản phẩm rồi thêm nhiều biến thể sau. `PATCH` sản phẩm không nhận trường tạo SKU này. UI thiết lập/sửa giá trên sản phẩm đã có dùng endpoint biến thể và version hiện hữu; không sao chép giá vào bảng products, không đổi SQL hoặc tạo bút toán nhập kho.

Vai trò nhân viên chỉ lấy từ `employee_roles`/`roleIds` để hiển thị và kiểm tra quyền. Web quản trị không nhập/hiển thị `position` riêng trong cấp tài khoản, danh sách, form hay chi tiết nhân viên. `EmployeeInput.position` và nhánh STAFF của `CreateAccountInput.position` là trường tùy chọn deprecated cho client cũ; tạo hồ sơ không gửi trường này sẽ lưu chuỗi rỗng vào cột legacy NOT NULL, cập nhật bỏ trường sẽ giữ giá trị cũ. Không sao chép tên vai trò vào cột này, không dùng nó cấp quyền và không sửa/xóa dữ liệu cũ hoặc schema đang chạy.

`api.controller.ts` ghép từng operation OpenAPI với handler đã đăng ký; thiếu hoặc thừa handler khiến startup thất bại. Adapter kiểm tra path/query/body/header bằng Ajv, xác thực, quyền, transaction và envelope. `VALIDATE_RESPONSES=true` bật kiểm tra response theo hợp đồng, được dùng trong bộ tích hợp.

| Phần | Trách nhiệm |
|---|---|
| `core` | Cấu hình, pg pool, transaction theo AsyncLocalStorage, lỗi, hợp đồng, registry và CRUD chung (`crud.ts`) |
| `auth` | STAFF/CUSTOMER, phiên, Argon2id, JWT, refresh/reset, chính sách quyền |
| `accounts` | Tài khoản, tạo tài khoản, vai trò, quyền, phân quyền từng tài khoản |
| `employees` | Hồ sơ nhân viên, bảo vệ ADMIN cuối cùng khi khóa/xóa |
| `customers` | Khách hàng (quản trị), hồ sơ và địa chỉ của khách |
| `catalog` | Loại sản phẩm, thương hiệu, sản phẩm, SKU, ảnh, banner, API công khai |
| `suppliers` | Nhà cung cấp và giá báo theo biến thể |
| `promotions` | Chương trình khuyến mãi, điều kiện, voucher, bộ tính ưu đãi |
| `cart` | Giỏ hàng (không giữ kho) |
| `orders` | Quote, đặt hàng, thu/hoàn tiền, tính giá |
| `inventory` | Bút toán kho, phiếu nhập, điều chỉnh, hóa đơn |
| `reports` | Dashboard độc lập; SQL ma trận tổng hợp/nhân viên/khách hàng/sản phẩm, Excel snapshot và PDF chia kỳ |
| `files` | Upload ảnh thật, PDF Unicode, Excel |

SQL luôn truyền tham số; tên bảng/cột sắp xếp chỉ lấy từ cấu hình cho phép. Mọi mutation nghiệp vụ chạy cùng một transaction; các service dùng lại client hiện hành. Quote/report dùng snapshot/khóa phù hợp. Request log ghi requestId, route template, HTTP status và thời gian; không ghi body chứa mật khẩu/token.

## Xác thực và phân quyền

Vai trò ADMIN/SALES/WAREHOUSE/ACCOUNTANT/CUSTOMER có bộ quyền cố định theo migration 004; không còn operation PATCH `/admin/roles/{id}/permissions` hoặc permission `roles.update`. GET vai trò chỉ đọc. PUT `/admin/accounts/{id}/roles` dùng version tài khoản, xác thực ADMIN, khóa account rồi employee theo thứ tự thống nhất, cập nhật employee_roles (tối đa một vai trò mỗi nhân viên) và thu hồi phiên trong cùng transaction. Endpoint gán vai trò qua employee vẫn được hỗ trợ với version nhân viên. CUSTOMER không được đổi sang vai trò STAFF và nhân viên không nhận CUSTOMER; chặn loại bỏ admin hoạt động cuối cùng. Account DTO có `code`, `roleIds`; Principal có `accountCode`.

Mã nghiệp vụ dùng bảng `business_code_counters`, hàm `halora_code` cấp số theo tiền tố trong transaction và trigger theo dõi mã nhập hợp lệ để tránh trùng lần cấp sau. Lpad tối thiểu hai chữ số, không cắt phần số khi vượt 99. Migration 003 đổi mã hiện có bằng bảng ánh xạ tạm, cập nhật snapshot SKU/mã đơn/voucher theo UUID và tạo check format. Khóa UUID, số tiền, số lượng, mật khẩu và bút toán kho giữ nguyên. Account hiển thị TK01; các tiền tố còn lại ghi trong README. SKU/voucher mới có thể bỏ trống để database cấp mã, mã đã cấp không sửa qua API.

- STAFF và CUSTOMER web dùng refresh cookie HttpOnly riêng, SameSite=Lax; CUSTOMER TOKEN trả refresh token cho máy khách tương thích cũ. Access token sống 15 phút; refresh sống 30 ngày, server chỉ lưu SHA-256 hash.
- Refresh xoay vòng và nhận diện lần dùng lại token trước; thu hồi phiên phải commit kể cả response 401. Client chia sẻ một Promise refresh mỗi realm, gồm cả khôi phục phiên sau reload.
- Mỗi request kiểm tra trạng thái account, hồ sơ, authVersion, phiên chưa thu hồi và quyền hiện tại. Khóa tài khoản/đổi quyền/đổi mật khẩu thu hồi phiên liên quan. Bảo vệ quản trị viên hoạt động cuối cùng.
- Cookie refresh/logout kiểm tra Origin và Fetch Metadata. CORS chỉ cho origin cấu hình; mật khẩu Argon2id, auth/media rate limit, helmet và giới hạn body/file.
- Reset gửi SMTP thật; response forgot-password chung để không tiết lộ email có tài khoản. Token reset lưu hash, hạn 30 phút, chỉ dùng một lần; reset thu hồi các phiên cũ.
- Quyền có dạng `orders.confirm`, `goodsReceipts.post`, `reports.export`; xem migration 002. `/admin` chỉ STAFF; `/me` chỉ CUSTOMER và luôn lọc theo chủ thể đã xác thực.

## Hồ sơ cá nhân

`GET /auth/profile` và `PATCH /auth/profile` dành cho mọi tài khoản đã đăng nhập, gồm ADMIN, nhân viên không có quyền quản lý nhân sự và CUSTOMER. Backend lấy accountId từ phiên xác thực; không nhận ID người khác trong path/body. DTO dùng chung `AccountProfile` và `AccountProfileUpdateInput`: fullName, email, phone, version; response thêm accountId, realm, username.

PATCH khóa account và hồ sơ trong transaction, kiểm tra version rồi cập nhật các trường được phép. Email đồng bộ giữa account và hồ sơ nhân viên; hồ sơ khách đọc email từ account. Khi đổi email, token reset chưa sử dụng bị vô hiệu; phiên hiện tại tiếp tục hoạt động. Unique email theo realm bảo đảm xung đột rollback cả thay đổi tên/điện thoại. Không thay username, vai trò, trạng thái hay chức vụ qua endpoint này. Không cần migration vì dùng các cột đã có. Web/app dùng API client chung, hiển thị dữ liệu thật và cập nhật tên sau khi lưu; phần mã quyền được bỏ khỏi trang hồ sơ.

## Form voucher một mã và tương thích dữ liệu

POST /admin/promotions/voucher-programs và PUT /admin/promotions/:id/voucher-program lưu promotion + voucher trong một transaction, dùng quyền promotions.create/update hiện có. Một discountValue được ánh xạ thành discountPercent hoặc discountAmount; fixed bỏ cap. Metadata mặc định description null khi tạo, giữ description cũ khi sửa. Mã voucher tự đặt 1–255 ký tự, trim và chuẩn hóa hoa, unique không phân biệt hoa/thường; POST /admin/promotions/voucher-code cấp số VC trước khi lưu, không tạo dữ liệu nghiệp vụ, có thể có khoảng trống số. Dùng version chương trình và voucherVersion để phát hiện sửa đồng thời.

Một mã: giới hạn hiệu lực cũ là min các maxUses khác null; UI đọc theo giá trị đó, lần lưu chuyển sang vouchers.max_uses và đặt promotions.max_uses=null. Trạng thái quản lý duy nhất là promotions.status (DRAFT/ACTIVE/PAUSED); vouchers.status được lưu ACTIVE để giữ hợp đồng cũ và chương trình quyết định hiệu lực. Mã INACTIVE cũ dưới chương trình ACTIVE được đọc thành PAUSED trước khi lưu, tránh tự bật mã. ENDED cũ chỉ xem, không khôi phục qua form mới. Chương trình nhiều mã tiếp tục dùng editor/API cũ; không hợp nhất các giới hạn có phạm vi khác. Trần fixed cũ được đổi thành giá trị giảm hiệu lực min(fixed,cap), không tăng mức giảm khi bỏ ô cap. Không sửa schema hay lịch sử.

Từ chối xóa chương trình voucher ACTIVE hoặc mã ACTIVE thuộc chương trình ACTIVE; phải tạm dừng trước. Sổ promotion_usage và FK tiếp tục cấm xóa mọi cấu hình đã dùng/liên kết đơn, kể cả khi đơn đã hủy hoặc sửa bỏ ưu đãi. Giá/điều kiện sửa chỉ tác động quote/đơn mới; snapshot đơn cũ bất biến. Form mới yêu cầu giảm > 0, mỗi khách nguyên dương, kết thúc sau bắt đầu; API cũ còn giữ semantics 0/null để bảo toàn cấu hình cũ.
## Trợ lý tư vấn sản phẩm (AI)

`POST /me/assistant/chat` (chỉ CUSTOMER) nhận `messages` tối đa 20 tin, mỗi tin 2000 ký tự, và trả `{ reply, products }`. Trợ lý gọi API chat-completions tương thích OpenAI (mặc định opencode Go, mô hình `deepseek-v4.1-flash`) bằng `fetch`, với hai công cụ (function calling) chỉ đọc chạy SQL tham số hóa trên `api_public_products`, `product_variants` và `inventory_balances`: `search_products` (từ khóa, loại, khoảng giá; chỉ sản phẩm ACTIVE còn tồn) và `get_product` (biến thể, giá, tồn). System prompt buộc trả lời tiếng Việt chỉ từ kết quả công cụ; sản phẩm trong response lấy từ DB, không bịa giá.

Cấu hình qua `ASSISTANT_API_KEY` (bắt buộc để bật), `ASSISTANT_BASE_URL` (mặc định `https://opencode.ai/inference/go/openai/v1`) và `ASSISTANT_MODEL` (mặc định `deepseek-v4.1-flash`); có thể đổi sang nhà cung cấp OpenAI-compatible khác chỉ bằng cấu hình. Client gửi `x-opencode-session` ổn định và user-agent `halora-assistant/1.0` theo hướng dẫn của opencode Go. Thiếu khóa trả 503 `ASSISTANT_UNAVAILABLE`; lỗi rate limit/timeout/5xx được ánh xạ thành 429/504/503 với thông báo tiếng Việt, không lộ chi tiết nội bộ và không ghi nội dung tin nhắn/khóa vào log. Vòng gọi công cụ tối đa 4 lượt, mỗi request có timeout. Giới hạn 10 câu hỏi/phút mỗi tài khoản bằng bộ đếm trong bộ nhớ tiến trình (reset khi khởi động, không chia sẻ giữa nhiều replica). Hội thoại chỉ nằm trong bộ nhớ màn hình app, không lưu AsyncStorage/localStorage.

## Tiền, quote và ưu đãi

Tất cả tiền là chuỗi số nguyên VND, tối đa 18 chữ số. Không tính tiền giao dịch bằng JavaScript Number. Phí vận chuyển mặc định `SHIPPING_FEE=30000`.

1. Tính giá gốc từng dòng từ SKU hiện hành, chọn một ưu đãi sản phẩm tốt nhất.
2. Chọn một ưu đãi đơn tốt nhất trên số tiền còn lại.
3. Áp dụng tối đa một voucher trên số còn lại sau hai bước trên.
4. Cộng phí giao hàng; giảm giá không tác động phí giao hàng.

Ngưỡng xét trước bước giảm tương ứng; phần trăm tính theo điểm cơ bản và làm tròn xuống mỗi bước. Khi bằng tiền giảm chọn ID quy tắc theo thứ tự ổn định. `quoteToken` ký HMAC, hạn 5 phút, gắn khách hàng, input và fingerprint trạng thái giá/ưu đãi/địa chỉ. Đặt/sửa đơn tính lại và từ chối quote hết hạn/thay đổi.

Voucher HELD lúc tạo đơn, USED lúc xác nhận đơn, RELEASED lúc hủy hợp lệ (kể cả đơn đã xác nhận). Khóa dòng voucher và tính HELD+USED để không vượt giới hạn tổng hoặc mỗi khách; lặp xác nhận/hủy không cộng/trả lượt lần nữa. Sửa đơn tính lượt đang giữ của chính đơn đó đúng một lần. Giới hạn tổng null là không giới hạn; giới hạn bằng 0 không cho dùng. Không được giảm giới hạn xuống dưới số lượt đang giữ/đã dùng.

Migration 007 giữ bốn bảng cấu hình `promotions`, `product_promotion_rules`, `order_promotion_rules`, `vouchers`; thêm sổ `promotion_usage` ghi nhận điều kiện từng được áp dụng, kể cả sau khi đơn chờ xác nhận được sửa bỏ ưu đãi. Điều kiện sản phẩm/hóa đơn có mã KMSP01/KMHD01, UUID vẫn là khóa liên kết. Chương trình và điều kiện chưa dùng được sửa/xóa; chương trình đã dùng được sửa tên, mô tả, tạm ngừng/kết thúc, giữ thời hạn. Điều kiện đã dùng vẫn cho sửa phần trăm/ngưỡng/trần cho đơn mới, giữ sản phẩm/biến thể và mã voucher; các snapshot trên đơn cũ giữ nguyên. Không xóa cấu hình từng được áp dụng. ENDED không được bật lại hoặc sửa/thêm điều kiện.

Migration 008 bổ sung `promotions.type` bắt buộc PRODUCT/ORDER/VOUCHER. Mỗi chương trình chỉ chứa một loại; generated constant và khóa ngoại ghép `(promotion_id, promotion_type)` bảo vệ cả SQL trực tiếp và cập nhật đồng thời. API chỉ cho đổi loại khi chưa có điều kiện, chưa từng áp dụng và chưa ENDED. Chương trình cũ có nhiều loại được tách, giữ UUID điều kiện/voucher, mã voucher và toàn bộ lịch sử tài chính. `promotion_usage` giữ nguyên liên kết lịch sử; view `api_promotions.has_usage` đồng thời xét cha hiện tại của điều kiện để bảo vệ chương trình được tách. Đơn mới vẫn kết hợp ưu đãi từ các chương trình khác nhau theo thứ tự sản phẩm → hóa đơn → voucher.

Danh sách chương trình hỗ trợ mã/tên, loại (`type`), trạng thái, sản phẩm và khoảng hiệu lực giao nhau với `from`/`to` (ISO 8601, gồm hai đầu). Output chương trình có `type, hasConditions, hasUsage, version`. Trang chi tiết chỉ hiện danh sách điều kiện tương ứng loại đã chọn; danh sách phân trang/tìm mã ở server; output điều kiện có `hasUsage` và version. Phần trăm 0–100, ngưỡng/trần không âm; trần null không giới hạn, trần 0 giảm 0 đồng. UI gọi PATCH có version và hiển thị lỗi 409 để tải lại, không tự tính số tiền giảm.

## Giới hạn tồn có thể bán

Mỗi SKU có `availableQuantity = max(0, stockQuantity - lowStockThreshold)`. Giữ nguyên tồn thực tế và cấu hình ngưỡng, không đổi schema/view SQL chính thức. API chi tiết sản phẩm công khai và dòng giỏ thêm availableQuantity; isAvailable chỉ đúng khi hàng đang bán và availableQuantity > 0. Lọc sản phẩm inStock dùng tồn lớn hơn ngưỡng. Storefront dùng giới hạn này, báo hết hàng ở ngưỡng và chặn thanh toán nếu giỏ cũ vượt mức mới; nút giảm đưa lượng vượt mức về giới hạn hiện tại.

Backend kiểm tra tổng số lượng đã có khi thêm giỏ, cập nhật giỏ, báo giá giỏ/thanh toán, tạo/sửa đơn và xác nhận. Lỗi 409 INSUFFICIENT_STOCK nêu SKU và lượng tối đa hoặc hết hàng. Báo giá/đặt hàng khóa chia sẻ SKU rồi số dư kho theo UUID; xác nhận khóa chia sẻ SKU trước khóa cập nhật số dư, đọc lại ngưỡng và số dư rồi mới xuất kho/ghi sổ cùng transaction. Điều chỉnh/nhập/hủy hoàn kho vẫn dùng quy trình hiện có và được phép phản ánh tồn dưới ngưỡng. Đơn chờ không giữ kho; xác nhận cạnh tranh chỉ thành công khi lượng còn lại ít nhất bằng ngưỡng.

## Kho, chứng từ và thanh toán

Tạo/sửa nháp phiếu nhập: request dòng hàng chỉ có `variantId` và `quantity`, không nhận `unitCost`. Trong transaction, backend khóa chia sẻ nhà cung cấp ACTIVE và liên kết `supplier_variants` tương ứng ACTIVE, lấy `quoted_cost_price` (kể cả 0), tính bằng BigInt rồi lưu snapshot đơn giá/thành tiền/tổng phiếu. Khóa giữ giá/trạng thái nhất quán đến khi lưu xong. Khi sửa nháp, chốt lại theo báo giá hiện tại; đọc phiếu hoặc ghi nhận không tự lấy giá mới. Đổi báo giá sau khi lưu không thay dữ liệu phiếu; chứng từ đã ghi nhận vẫn không sửa trực tiếp. UI dùng chung cache danh sách cung ứng đủ trang cho ô SKU và giá báo chỉ đọc, có trạng thái tải/lỗi và làm mới. Đổi NCC xóa SKU cũ, giữ số lượng; giá hiển thị theo cặp mới. Hợp đồng OpenAPI và `GoodsReceiptItemInput` đã bỏ trường đơn giá đầu vào; response vẫn có `unitCost`.

```text
PENDING_CONFIRMATION → CONFIRMED → SHIPPING → COMPLETED
          ↓                 ↓
       CANCELLED         CANCELLED
```

Giỏ/đơn pending chưa giữ kho. Confirm khóa các SKU theo thứ tự cố định, kiểm tra số dư, xuất kho và ghi sổ cùng transaction. Cancel pending không đổi kho; cancel confirmed hoàn một lần. Khách chỉ sửa/hủy pending; nhân viên hủy trước giao. Đã confirmed khóa thông tin thương mại.

Receipt/adjustment DRAFT chưa đổi kho; POSTED mới áp dụng, không sửa/xóa sau đó. Lịch sử lấy thời điểm post thực tế, không dùng ngày chứng từ để ghi lùi kho. Số dư luôn khớp tổng ledger.

COD/chuyển khoản đối soát thủ công: tạo payment PENDING, confirm thành SUCCEEDED, không thu vượt tổng còn thiếu. Khóa đơn serialize thanh toán; reference unique chống đối soát trùng. Hoàn tất cần đã SHIPPING và thu đủ. Hủy đơn đã thu tạo refund PENDING; confirm refund ghi nhận hoàn thực tế, fail không tăng đã hoàn. Không hỗ trợ đổi trả sau hoàn tất trong phiên bản này.

Hóa đơn chỉ tạo từ đơn COMPLETED, một hóa đơn/đơn. Tổng hóa đơn là tổng dòng theo **giá gốc snapshot**. Giảm giá, phí giao hàng và số phải trả theo dõi ở đơn; không gọi giá trị hóa đơn là tiền thực thu. Invoice DRAFT có thể sửa note/lấy lại dòng nguồn; POSTED khóa. Invoice không tác động kho.

`Idempotency-Key` là UUID, duy nhất theo tài khoản; retry cùng thao tác dùng lại cùng khóa. Advisory lock và bảng `idempotency_keys` lưu response cùng transaction nghiệp vụ. Cùng khóa khác method/path/body trả `IDEMPOTENCY_CONFLICT`; cập nhật stale version trả `VERSION_CONFLICT`. Kết quả đã commit được giữ trong database; chưa có job tự xóa khóa theo TTL.

## Báo cáo và xuất file

DashboardService giữ riêng endpoint /admin/dashboard và DashboardData, các chỉ tiêu/series/đơn hàng như trước; không gọi dispatcher của báo cáo. ReportsService chỉ đăng ký summary/employees/customers/products. Các endpoint sales/payments/inventory/purchases/promotions/activity và bộ lọc so sánh cũ đã gỡ, không có alias.

ReportsService dùng snapshot READ ONLY REPEATABLE READ cho các query đếm, tổng toàn bộ và dữ liệu trang. Tổng hợp lấy header hóa đơn POSTED theo issued_at và phiếu nhập POSTED theo posted_at. Thu = tổng hóa đơn giá gốc, chi = tổng nhập, lợi nhuận = thu − chi. Nhân viên/khách hàng lấy tổng header, sản phẩm lấy sum(quantity)/sum(line_total) theo product_id để không nhân tiền khi ghép nhiều dòng. Nhãn lấy snapshot mới nhất trong kỳ theo thời gian/khóa phụ ổn định; đối tượng ngừng hoạt động có phát sinh vẫn được giữ.

ReportQuery dùng ngày lịch gồm cả ngày đầu/cuối tại Asia/Ho_Chi_Minh; MONTH/QUARTER chọn một năm, YEAR tối đa 10 năm. SQL đổi ngày thành khoảng timestamp nửa mở; các kỳ trống được điền 0 sau khi query thành công. Tiền aggregate là ReportAmount có dấu, không giới hạn 18 chữ số như tiền của một chứng từ; SQL numeric và BigInt bảo toàn chính xác. Phân trang không làm đổi tổng cuối bảng. Hợp đồng, trường, ví dụ và giới hạn tại [report-matrices.md](../handoff/report-matrices.md).

FileService dùng exporter ma trận mới; tiện ích PDF hóa đơn/phiếu nhập và upload ảnh giữ nguyên. Excel có metadata phiên bản, bảng và tổng đối chiếu được; ô tiền đến 15 chữ số dùng số, lớn hơn dùng chuỗi. Đọc file chỉ trong RAM, không ghi DB/kho/cache idempotency. Tiền/nội dung/giới hạn/ZIP được kiểm tra, không thực thi công thức/liên kết/macro. PDF A4 ngang chia tối đa bốn kỳ (sản phẩm hai kỳ) mỗi phần, lặp tiêu đề và không dùng ellipsis cho tên/số tiền. Upload ảnh vẫn nhận JPEG/PNG/WebP tối đa 8 MB, file trong uploads; đọc Excel là luồng riêng tối đa 10 MB.

## Kiểm tra và bàn giao

Migration 006 thêm `thumbnail_media_id` cho brands/products, FK RESTRICT tới media_assets, index và các view api_brands/api_products; api_public_products ưu tiên ảnh đã chọn rồi fallback thư viện ảnh. CRUD input chấp nhận ID media tùy chọn, output có ID và URL. PUT `/{products|brands}/{id}/thumbnail` kiểm tra quyền cập nhật, khóa bản ghi, kiểm tra version/media tồn tại và audit cùng transaction. Upload vẫn qua `/admin/media` (PNG/JPEG/WebP <=8MB); URL do backend tạo, file trong volume uploads. Cart/quote ưu tiên ảnh biến thể, ảnh đại diện, rồi ảnh chung. Ảnh trên giao dịch đã ghi nhận không bị sửa theo hồ sơ sản phẩm. Web dùng chung ThumbnailUpload/ThumbnailModal cho form và bảng; app ưu tiên ảnh đại diện đầu thư viện hiển thị. Không thêm ảnh hay dữ liệu placeholder.

Migration 005 xử lý yêu cầu bỏ nhãn dữ liệu: làm sạch các cột nội dung hiển thị trên toàn bộ bảng nghiệp vụ, gồm tên/mô tả/địa chỉ/ghi chú và snapshot tên khách, sản phẩm, nhân viên, nhà cung cấp, ưu đãi trên giao dịch. Chỉ cập nhật giá trị có nhãn; giữ nguyên UUID/mã, credentials/email, số tiền và tồn kho. Response idempotency được làm sạch theo tên trường hiển thị, không sửa fingerprint hoặc các trường kỹ thuật. File seed tạo nội dung sạch ngay từ đầu; marker seed được giữ để lần chạy lại không ghi đè dữ liệu.

Bộ seed SQL và công cụ nạp seed đã được gỡ theo yêu cầu ngày 18/10/2026. Cài đặt chỉ dùng database/schema.sql, không tạo tài khoản/dữ liệu nghiệp vụ; admin tạo bằng lệnh bootstrap riêng.

Nginx bản build dùng upstream có shared zone và `resolve`, truy vấn DNS nội bộ Docker `127.0.0.11` mỗi 5 giây để cập nhật địa chỉ container API. Các đường `/api/` và `/media/` giữ nguyên URI. Healthcheck web kiểm tra HTML lẫn `/api/v1/ready` qua proxy. pg pool có listener cho lỗi kết nối đang chờ; pg loại bỏ client hỏng và mở kết nối mới cho yêu cầu sau. Listener chỉ ghi thông báo cố định, không ghi đối tượng lỗi/client chứa thông tin kết nối. Không tự chạy lại transaction nghiệp vụ đang lỗi. Script `verify-docker.ts` khởi động lại riêng database, xác nhận API không bị khởi động lại, rồi tạo lại API mà giữ web đang chạy để kiểm tra phục hồi và volume.

Trên Windows, Docker Compose cần Docker Desktop với Linux Engine đang chạy. Lỗi thiếu pipe `dockerDesktopLinuxEngine` xảy ra trước khi Compose có thể truy cập container; khởi động Desktop bằng `docker desktop start` hoặc Start Menu, chờ `docker version` có phần Server rồi chạy lại Compose. Giữ nguyên named volume PostgreSQL và ảnh khi xử lý lỗi này; hướng dẫn thao tác nằm trong README.

`backend/api/test` kiểm tra trực tiếp PostgreSQL và HTTP, không thay thế bằng mock database. Có kiểm tra cạnh tranh, ledger, snapshot, quyền, bootstrap, SMTP, web, file và hợp đồng response. Các dữ liệu test chỉ trong database tên ngẫu nhiên tách riêng. README ghi lệnh chạy; `docs/handoff/verification.md` ghi phạm vi kiểm chứng thực tế và giới hạn môi trường Docker.


## Hoàn thiện khuyến mãi — 18/10/2026

`promotions/promotion-pricing.ts` là bộ tính chung cho PRODUCT trong catalog/chi tiết và checkout; `PricingService.calculate` dùng cùng quy tắc cho giỏ, báo giá, tạo/sửa đơn. Tiền VND dùng BigInt, phần trăm tối đa hai chữ số thập phân, làm tròn xuống trên tổng dòng/cấp đơn. `discountType=PERCENT` giữ tương thích; `FIXED` cần `discountAmount` và `discountPercent=0`. Tiền cố định PRODUCT áp dụng một lần trên mỗi dòng đủ `minQuantity`, không nhân thêm theo số lượng. `maxDiscountAmount=null` không trần; 0 chặn toàn bộ tiền giảm. Mỗi cấp giảm bị chặn tại tiền hàng còn lại; shipping không được giảm.

Migration 010 thêm cách giảm/số tiền vào ba bảng điều kiện và `promotions.max_uses`. `committedUses` đếm DISTINCT đơn chưa hủy qua `order_discounts`: đơn chờ giữ lượt, đơn xác nhận/hoàn tất tiêu thụ lượt, hủy hoàn lượt. Một chương trình áp dụng nhiều dòng vẫn chỉ tính một lượt/đơn. Sửa đơn chờ loại trừ chính đơn khỏi bộ đếm và thay snapshot trong cùng transaction. `promotion_usage` vẫn là sổ từng áp dụng phục vụ bảo vệ cấu hình, không dùng làm bộ đếm vì giữ lịch sử cả đơn hủy/sửa bỏ ưu đãi.

Pricing khóa các chương trình ACTIVE theo UUID tăng dần trước khi đọc bộ đếm; đặt đơn giữ khóa tới commit snapshot. Quản trị sửa giới hạn cũng khóa parent, không được hạ dưới số đơn đã dùng/giữ. Khóa voucher trước khóa biến thể để khớp thứ tự xác nhận/hủy và tránh vòng chờ. Báo giá không giữ lượt; đặt đơn tính lại từ database và so quote hash. Khi chương trình hết hạn/hết lượt, backend trả lỗi voucher hoặc QUOTE_CHANGED thay vì tự tạo đơn với tổng mới. Việc tuần tự hóa chương trình ACTIVE ưu tiên tính đúng cho kho đơn hiện tại; cần đo contention trước khi mở rộng lưu lượng lớn.

`POST /me/cart/quote` nhận items/voucherCode, trả items/amounts/discounts, không cần địa chỉ và không cấp token đặt đơn. Phí vận chuyển hiện cố định theo SHIPPING_FEE. `GET /products/{id}?quantity=N` trả tổng dòng sau PRODUCT cho N; `discountedPrice` là giá bình quân nguyên VND làm tròn xuống, `lineTotal` là tổng chính xác. UI hiển thị tổng dòng khi mua nhiều đơn vị. Catalog có originalPriceFrom tương ứng biến thể có discountedPriceFrom thấp nhất; không ghép giá gốc của biến thể khác. discountedPriceTo là giá sau PRODUCT cao nhất trong các SKU ACTIVE, gồm SKU hết hàng. Hai đầu khoảng giá luôn tính với một đơn vị, bằng nhau khi cùng giá và null khi không có SKU ACTIVE; storefront dùng để hiển thị khoảng giá.

Admin dùng chung `PromotionConditionFields` cho tạo chương trình và sửa điều kiện. Tạo mới lưu DRAFT → tạo điều kiện đúng loại → chuyển trạng thái đã chọn. Nếu bước sau lỗi, giữ bản nháp và mở cửa sổ chỉnh sửa kèm thông báo, không báo thành công giả. API quản lý hiện có vẫn kiểm tra quyền và version. Voucher cho phép tự đặt mã như BEAUTY01, SALE10, WELCOME; chỉ mã tự động dùng VC01…. Trigger chỉ theo dõi mã dạng VC kèm số trong giới hạn bigint, tránh lỗi với mã không có hậu tố số hoặc hậu tố quá lớn.

Thanh toán vẫn COD/chuyển khoản đối soát thủ công. Một lần đối soát FAILED không hủy đơn nên giữ lượt cho lần thử tiếp theo; hủy đơn hợp lệ mới RELEASED. Không có cổng thanh toán ngoài hoặc callback thất bại tự động được bổ sung.


### Cấu hình giảm giá trực tiếp tại danh sách

Web quản trị dùng một modal tại `/promotions?edit=<id>` cho thông tin chương trình và các trường giảm giá theo loại. Bấm mã KM hoặc nút Chỉnh sửa mở cùng modal; đã bỏ bảng ưu đãi, tìm kiếm, phân trang, nút Thêm ưu đãi và form lưu riêng. `PromotionConditionFields` dùng chung cho tạo/sửa; `loadPromotionConditions` nạp đủ các trang để không bỏ sót cấu hình hiện có. PRODUCT hỗ trợ thêm dòng sản phẩm áp dụng trong form. Cấu hình theo loại nằm ngay sau loại/tên chương trình; bộ chọn Sản phẩm áp dụng hiển thị trong vùng đầu modal thay vì dưới các trường metadata. Voucher hiển thị Số tiền giảm tối đa (VND) cạnh phần trăm/số tiền giảm, dùng lại maxDiscountAmount của API và bộ tính giá; trống là null, 0 giữ nguyên nghĩa không giảm. Một nút Lưu thay đổi gọi API metadata và các điều kiện thay đổi, bỏ qua điều kiện không đổi để giữ version và hỗ trợ sửa metadata chương trình ENDED. API hiện có tách request: nếu có lỗi sau khi metadata đã lưu, UI báo rõ phần đã lưu và nạp lại cấu hình thực tế, không báo thành công toàn bộ. Quyền, version và bảo vệ dữ liệu từng dùng vẫn do backend kiểm tra. Route cũ `/promotions/:id` chỉ redirect tương thích sang danh sách và mở modal.


## Một nguồn SQL — 18/10/2026

`schema-install.ts` cài database/schema.sql trong transaction dưới khóa advisory. Baseline tại pgmigrations có dạng schema.sql:<SHA-256>; nguồn không đổi thì bỏ qua, nguồn khác hoặc schema có dữ liệu chưa được khởi tạo thì dừng, không xóa. db:init và bí danh db:migrate gọi cùng bộ khởi tạo; Compose tiếp tục chạy service migrate trước API. Đã bỏ node-pg-migrate và các file SQL migration/seed. Database/schema.sql chứa toàn bộ cấu trúc Docker đã xuất cùng quyền/vai trò hệ thống và counter 0. Các phần nhắc migration cũ trong tài liệu này chỉ ghi lịch sử triển khai.

Chuyển đổi voucher trên database đã cài được thực hiện riêng bằng `pnpm db:upgrade-voucher-codes`: kiểm tra baseline và DDL cũ, thay check/hàm bộ đếm trong transaction, cập nhật marker SHA-256, không sửa hàng hay snapshot. Không gọi trong startup; database mới dùng nguồn SQL duy nhất. Chi tiết vận hành nằm trong `docs/handoff/voucher-program-form.md`.

### Đồng bộ source mobile trên Windows — 29/10/2026

Service mobile chạy scripts/start-docker.mjs: mount source/config ở /workspace chỉ đọc, so sánh nội dung mỗi giây rồi đồng bộ vào /app trên filesystem Linux. Metro theo dõi file Linux, khởi động --clear và phục vụ cổng 8084; khắc phục trường hợp bind mount Windows đổi byte nhưng Metro không nhận sự kiện. Chỉ mirror source trong container bị ghi, không tác động dữ liệu hoặc source host. Composition root mobile dùng uuid.v4 từ Expo core thay cho import ExpoCrypto gây lỗi nạp trên Android; quy trình Idempotency-Key, SecureStore và API/backend giữ nguyên.

### Banner trang chủ mobile — 29/10/2026

Component HomeBanners gọi CatalogRepository.banners → API client chung → GET /api/v1/banners hiện có. Backend tiếp tục quyết định banner ACTIVE và thứ tự sort_order/created_at. Mobile hiển thị ảnh, title, subtitle từ response; media URL cũ được chuyển origin bằng resolver hiện có. API rỗng ẩn khối, lỗi có thử lại; refetch khi Home focus, chuyển trước/sau nếu nhiều banner. Không thêm endpoint, thay schema hoặc ghi dữ liệu; client 1.0.1 đang đóng gói trong mobile đã hỗ trợ PublicBanner/banners.listPublic.

## Projection cho tìm kiếm sản phẩm trong RAM

GET `/products` và `/admin/products` giữ hợp đồng query cũ, bổ sung kiểu dòng danh sách chứa `searchSkus`; dòng quản trị thêm `variantSummary` cho tất cả SKU. CatalogService (`productListData`) gộp theo `product_id` cho một trang trong một truy vấn, không tạo schema/migration mới. Client tải đủ trang và lọc tại bộ nhớ; Database.query vẫn thực thi SQL khi tải/làm mới. Xem [chi tiết](../handoff/product-memory-search.md).

## Quyền riêng tài khoản — 05/11/2026

AuthService dùng effectivePermissions cho mọi principal STAFF. ADMIN nhận toàn danh mục; nhân viên nhận hợp quyền vai trò cộng ALLOW trừ DENY, loại các quyền chỉ dành cho ADMIN. AccountAccess đọc snapshot và lưu cấu hình trong transaction, kiểm tra lại người thao tác sau khi chờ khóa ADMIN, bảo vệ version/ADMIN cuối và thu hồi phiên chỉ khi dữ liệu đổi. Hai endpoint gán vai trò cũ đi qua cùng luồng, giữ quyền riêng trừ khi cấp ADMIN. Quyền sở hữu và guard nghiệp vụ tiếp tục áp dụng. POST cấp tài khoản cho hồ sơ có sẵn dùng lại createAccount và chấp nhận roleIds ban đầu. Chi tiết: [account-access.md](../handoff/account-access.md).
