# Halora — Kiến trúc hệ thống và mã nguồn

Cập nhật: 21/10/2026. Tài liệu mô tả cấu trúc hiện tại theo mã nguồn; yêu cầu và tiêu chí nghiệm thu nằm trong [README — SRS](../../README.md). Thông tin triển khai dưới đây mô tả cấu hình, không xác nhận trạng thái container đang chạy.

## Kiến trúc tổng thể

Halora sử dụng client–server với ba lớp logic: giao diện, xử lý nghiệp vụ và dữ liệu. Hai ứng dụng React SPA là admin và storefront gọi chung một backend NestJS qua REST API. Backend triển khai dạng monolith phân tầng; PostgreSQL là nơi lưu dữ liệu nghiệp vụ dùng chung. Toàn bộ mã nguồn nằm trong monorepo pnpm workspace.

Monorepo mô tả cách quản lý mã nguồn, monolith mô tả ranh giới triển khai backend, còn phân tầng mô tả trách nhiệm xử lý bên trong. Ba lớp logic không bắt buộc tương ứng ba tiến trình hoặc ba container.

```mermaid
flowchart LR
    A["Admin React SPA"] --> C["@halora/api-client"]
    B["Storefront React SPA"] --> C
    C -->|"HTTP /api/v1"| D["ApiController"]
    D --> E["Service nghiệp vụ"]
    E --> F["Database / pg"]
    F --> G[("PostgreSQL")]
    E --> H["Uploads"]
    E --> I["SMTP"]
```

## Các package trong workspace

| Package | Vị trí | Trách nhiệm |
|---|---|---|
| @halora/admin | frontend/admin | Web nhân viên, trang quản trị theo chức năng, component dùng chung và trạng thái xác thực |
| @halora/storefront | frontend/storefront | Web khách hàng responsive, danh mục, giỏ, đặt hàng và tài khoản |
| @halora/api | backend/api | HTTP API, nghiệp vụ, quyền/sở hữu, kho, thu/hoàn tiền, báo cáo và file |
| @halora/api-client | packages/api-client | TypeScript ESM client, types, refresh và Idempotency-Key cho hai web |

Danh sách package được khai báo tại [pnpm-workspace.yaml](../../pnpm-workspace.yaml). Lệnh dev build API client trước rồi chạy API và hai web. Thay code client cần build lại package để ứng dụng sử dụng đầu ra mới.

## Backend: Controller–Service–Database

[AppModule](../../backend/api/src/app/app.ts) đăng ký một ApiController và các service dùng chung cơ chế dependency injection của NestJS. Hiện chưa tách từng nhóm nghiệp vụ thành NestJS module độc lập và chưa có tầng Repository riêng. Service truy cập dữ liệu trực tiếp qua Database.

| Nhóm | Trách nhiệm và lưu ý |
|---|---|
| core | Cấu hình, lỗi, OpenAPI/validation, route registry, CRUD chung, pool, transaction theo AsyncLocalStorage và audit |
| auth | STAFF/CUSTOMER, đăng nhập, phiên, mật khẩu, JWT, refresh/reset và chính sách quyền |
| accounts | Tài khoản, vai trò, quyền và phân quyền từng tài khoản |
| employees | Hồ sơ nhân viên |
| customers | Khách hàng, hồ sơ và địa chỉ |
| catalog | Loại sản phẩm, thương hiệu, sản phẩm, biến thể, ảnh, banner và API công khai |
| suppliers | Nhà cung cấp và liên kết cung ứng |
| promotions | Khuyến mãi, điều kiện, voucher và bộ tính ưu đãi |
| cart | Giỏ hàng |
| orders | Tính giá, quote, đơn hàng và thu/hoàn tiền |
| inventory | Tồn có thể mua, bút toán kho, phiếu nhập/điều chỉnh và hóa đơn |
| reports | DashboardService độc lập và ReportsService tổng hợp bốn ma trận chứng từ; không còn bộ điều phối/sáu loại báo cáo cũ |
| files | Upload ảnh, lưu file, xuất chứng từ PDF và báo cáo PDF/XLSX |

Luồng request:

1. ApiController tìm operation theo hợp đồng OpenAPI và handler đã đăng ký.
2. Kiểm tra path/query/header/body; xác thực principal, realm và quyền endpoint.
3. Với mutation ngoài auth, mở transaction chung; nếu có Idempotency-Key hợp lệ, kiểm tra fingerprint và kết quả đã ghi nhận.
4. Handler/service kiểm tra sở hữu, version, trạng thái và quy tắc nghiệp vụ; truy vấn SQL qua Database. Nghiệp vụ kho/voucher dùng khóa phù hợp khi cạnh tranh.
5. Ghi kết quả idempotency khi áp dụng, commit hoặc rollback; đóng gói JSON, 204 hoặc file. Exception filter chuẩn hóa lỗi.

Auth tự quản lý một số ranh giới transaction để việc thu hồi phiên khi refresh replay vẫn được commit. Một số kiểm tra như readiness và idempotency nằm trực tiếp ở controller; ranh giới phân tầng hiện là cách tổ chức trách nhiệm thực tế, không phải tách biệt tuyệt đối giữa mọi lớp.

[core/contract.ts](../../backend/api/src/core/contract.ts) đọc OpenAPI và dựng validator. Controller đối chiếu handler thiếu/thừa khi khởi động. Response validation có thể bật bằng VALIDATE_RESPONSES; types của client được duy trì cùng hợp đồng, không mặc định coi là được sinh tự động.

## Frontend và phiên đăng nhập

Tìm kiếm nâng cao dành cho danh sách sản phẩm web khách hàng và Home app Expo. API công khai thêm filterVariants chỉ chứa giá sau ưu đãi và cờ còn mua được của từng SKU ACTIVE, không đổi schema. Package API client 1.0.3 dùng chung CustomerProductFilters/validator/URL/chip và đánh giá trên snapshot trước phân trang: nhiều lựa chọn cùng trường chấp nhận một giá trị, các trường cùng bắt buộc, loại trừ thắng bao gồm. Khoảng giá và còn hàng kiểm tra trên cùng SKU; tiền dùng BigInt. Snapshot công khai thiếu metadata báo lỗi cập nhật máy chủ. Web dùng dialog/panel và URL; app dùng Modal và state Home, đi qua domain/data/presentation. Không lưu snapshot bền vững. Admin đã gỡ component/hook/query tìm kiếm nâng cao trên 15 danh sách; API advancedFilter cũ và bộ kiểm thử SQL/quyền vẫn giữ để tương thích. Chi tiết tại [tìm kiếm nâng cao](../handoff/advanced-search.md).

Danh sách hóa đơn dùng main–sub form: CSS Grid chia danh sách bên trái và phiếu chi tiết bên phải, giữ ID đang chọn trong state và đánh dấu dòng khi bấm bất kỳ ô nào hoặc dùng Enter/Space. Bảng gom thông tin thành ba cột, tự xuống dòng thay cuộn ngang; khung chi tiết sticky và cuộn dọc riêng khi dài. Container query ở chiều rộng vùng nội dung tối đa 760px chuyển giữa danh sách và chi tiết cùng nút quay lại, giữ bộ lọc/phân trang khi quay lại; đổi bộ lọc/trang hoặc xóa nháp bỏ lựa chọn. `InvoiceDetailContent` dùng chung query API client và các mutation được phân quyền cho khung nhúng/trang trực tiếp; `InvoiceReceipt` chỉ trình bày snapshot dưới dạng phiếu bán hàng, không tự tính lại giá/tổng tiền. Không đổi API, schema hoặc quy trình lập/ghi nhận hóa đơn.

Admin tổ chức pages theo chức năng, components/common và components/layout cho phần dùng lại, context cho auth, utils cho định dạng/form và router cho điều hướng. Storefront gom chức năng vào catalog.tsx, commerce.tsx, account.tsx, auth.tsx và các file UI liên quan. Hai ứng dụng dùng React Router, TanStack Query và API client chung.

Danh sách sản phẩm quản trị bổ sung số lượng tồn thực tế và đơn giá theo SKU. TanStack Query tải các trang biến thể qua API client cho từng sản phẩm đang hiển thị, tổng hợp tồn và khoảng giá chỉ để trình bày; backend vẫn quyết định giá giao dịch và kiểm soát tồn. Cache tổng hợp nằm dưới khóa biến thể của sản phẩm để được làm mới khi sửa SKU; lỗi tải không thay bằng số 0. Không thêm cột database hoặc thay DTO/API trong thay đổi giao diện này.

Access token ở bộ nhớ; refresh token trong cookie HttpOnly riêng STAFF/CUSTOMER. CUSTOMER web gửi sessionTransport COOKIE. Storefront dùng Web Locks điều phối refresh nhiều tab. Không lưu dữ liệu nghiệp vụ hoặc refresh token trong localStorage; marker lần đặt chưa rõ kết quả không chứa payload/token.

Giá trên thẻ sản phẩm storefront dùng `discountedPriceFrom` và `discountedPriceTo` từ API catalog. Backend tính hai đầu khoảng giá theo một đơn vị của toàn bộ SKU ACTIVE sau khuyến mãi PRODUCT, kể cả SKU hết hàng; không tính ưu đãi theo đơn/voucher. Cùng giá hiển thị một mức, không có SKU ACTIVE hiển thị chưa có giá bán. Chi tiết chưa chọn SKU dùng cùng khoảng giá; khi chọn thì hiển thị giá/tổng dòng của SKU với số lượng hiện tại.

## Phân quyền theo tài khoản

`auth/access-policy.ts` tính quyền cho mọi principal STAFF: quyền các vai trò cộng ALLOW trừ DENY, ADMIN nhận toàn bộ danh mục quyền. Các quyền có guard ADMIN không được cấp riêng. `AccountAccess` dùng chung cho endpoint access và hai endpoint role cũ; khóa advisory ADMIN → tài khoản → nhân viên, kiểm tra lại phiên người thao tác sau khi chờ khóa, kiểm tra version, cập nhật và thu hồi phiên/ghi audit trong một transaction. Không đổi cấu hình thì không ghi hoặc thu hồi phiên. GET cấu hình dùng snapshot đọc nhất quán.

`account_permission_overrides` gắn tài khoản/quyền, PK kép và FK kép tài khoản/STAFF ngăn quyền riêng CUSTOMER. Giữ employee_roles và role_permissions hiện có. `/roles` là màn chính ADMIN với danh sách/chi tiết responsive, chọn dòng tài khoản bằng mọi ô hoặc Enter/Space, bản soạn ba trạng thái, xem trước quyền, chặn rời màn hình, đối chiếu 409 và đăng nhập lại khi tự đổi quyền. Hồ sơ nhân viên và Tài khoản chỉ dẫn tới màn này. Chi tiết hợp đồng/chuyển đổi tại [phân quyền tài khoản](../handoff/account-access.md).

## Dữ liệu và tích hợp

Sơ đồ [use case và chỉ mục quyền](use-cases.md) đối chiếu 12 nhóm chức năng với tác nhân thực tế trong source. File [halora-models.drawio](halora-models.drawio) thêm một tab `Use case Halora` vào bản database trên Drive, giữ nguyên tab database hiện có; 82 use case/tác vụ được chia thành 12 khung trên cùng tab để đọc theo chức năng. Tác nhân nhân viên theo ADMIN/SALES/WAREHOUSE/ACCOUNTANT, khách truy cập, khách hàng và SMTP; không tự suy ra quyền theo chức vụ hoặc vẽ tích hợp thanh toán/giao hàng chưa tồn tại. Kiểm chứng artifact và giới hạn môi trường ghi trong tài liệu use case.

Database dùng PostgreSQL 18 và SQL tham số hóa qua pg, không dùng ORM. Database.transaction chia sẻ client hiện hành bằng AsyncLocalStorage để các service trong cùng thao tác ghi nhận chung transaction. Có snapshot đọc phù hợp cho báo cáo/quote theo từng luồng.

Nguồn SQL chính thức duy nhất là [schema.sql](../../database/schema.sql). Khởi tạo dùng transaction, khóa advisory và checksum SHA-256 lưu tại pgmigrations. Cùng baseline chạy lại không sửa dữ liệu; nguồn/baseline khác bị từ chối. Bootstrap quản trị là lệnh riêng. Thay schema database đang sử dụng cần quy trình chuyển đổi được phép riêng.

Ảnh thật lưu trong uploads; database giữ metadata/liên kết media. SMTP phục vụ email reset. Chi tiết quy tắc tại [backend.md](backend.md), mô hình dữ liệu tại [database.md](database.md), hợp đồng tại [OpenAPI](../api/openapi.yaml).

## Triển khai và giới hạn xác minh

Compose bản build có db, migrate, api, admin, storefront và mailpit. Database dùng named volume; API có volume uploads. API chờ khởi tạo schema thành công, web chờ API healthy. Nginx phục vụ SPA và proxy API/media; healthcheck web kiểm tra HTML và readiness API.

Development có thể chạy trên host hoặc bằng Compose override. pnpm dev không tự khởi động PostgreSQL/SMTP, migrate, bootstrap hoặc chuyển dữ liệu giữa host và Docker. Hướng dẫn và cổng tại [operations.md](../handoff/operations.md).

Đợt cập nhật tài liệu ngày 21/10/2026 chỉ đối chiếu nguồn tĩnh và kiểm tra tài liệu; không chạy build/test nghiệp vụ, khởi động Docker hoặc kiểm tra runtime. Kết quả kiểm chứng cụ thể và lịch sử môi trường tại [verification.md](../handoff/verification.md).

## Icon điều hướng mobile

Home và layout Tabs của Expo dùng component trình bày AppIcon với `react-native-svg` 15.16.0 tương thích SDK 58. Nút Tìm/giỏ hàng trên Home dùng icon; bốn tab xếp icon trên nhãn tiếng Việt, giữ badge API, trạng thái chọn và điều hướng. Chi tiết tại [kiến trúc mobile](../../halora-mobile/docs/architecture.md).

## Danh sách sản phẩm dùng lại trong RAM

Admin, storefront và app dùng snapshot danh sách riêng trong TanStack Query, tải đủ các trang qua API client. Chỉ mục tìm kiếm và phép lọc/sắp xếp/phân trang dùng lại dữ liệu đã tải; từ khóa không nằm trong query key tải snapshot. SKU/tổng hợp biến thể được API trả theo trang, không truy vấn biến thể theo từng hàng quản trị. Chi tiết, vòng đời 5/30 phút, đồng bộ cache và giới hạn tại [tài liệu tìm kiếm sản phẩm](../handoff/product-memory-search.md).

## Lệnh rebuild cố định trên Windows

`pnpm docker:rebuild` là entrypoint cho toàn hệ thống, gọi wrapper Node `infra/scripts/rebuild-docker.mjs` rồi script PowerShell với `-Build`. Script tự chọn IPv4 Wi-Fi/Ethernet có gateway, kiểm tra Docker Linux/phiên Expo, cập nhật cấu hình cục bộ, dùng Compose gốc + overlay mobile và profile mobile để build/chạy API, admin, storefront, mobile; chờ healthcheck/readiness. Giữ named volume database/uploads và baseline an toàn; không bootstrap quản trị. Không phải chỉnh IP hoặc đổi lệnh khi chuyển mạng. Lệnh yêu cầu Docker Desktop và phiên Expo CLI đã được chuẩn bị.

## Toán tử giá công khai — 05/11/2026

API client 1.0.4 bổ sung priceOperator/priceValue cho state/URL khách hàng, validator và BigInt evaluator sáu phép gt/lt/gte/lte/eq/ne. LocalProductQuery nhận cùng kiểu; bộ chọn và gợi ý giá dùng matchingPublicFilterVariants trên cùng SKU với cờ còn mua được trước phân trang. Range minPrice/maxPrice cũ vẫn hoạt động; không trộn hai dạng điều kiện. Web select và app radio dùng customerPriceOptions/withCustomerPriceMode chung; chip xóa cả cặp điều kiện. Không chuyển các trường UI này sang query API hay thay dữ liệu/SQL. Mobile cập nhật vendor/lockfile trong repository riêng.

## Đồng bộ thanh trượt giá — 05/11/2026

API client 1.0.5 có catalogPriceCeiling/priceSliderState/priceAtSliderPosition dùng chung web/app. Parent memo hóa max từ snapshot đầy đủ; component slider nhận giá bản soạn và trả Money string. Giới hạn mở rộng được giữ bằng state UI trong sự kiện kéo, không dùng effect ghi state và không ghi DB/storage. Mốc kéo <=1000 chuyển qua BigInt, không đổi số tiền lớn sang Number; ô nhập giữ nguyên độ chính xác. Web range và native community slider cập nhật priceValue liên tục và khi kết thúc thao tác, kể cả chọn lại 0. Giao diện khoảng hai đầu và hợp đồng HTTP giữ nguyên.
Thanh trượt giá được hiển thị cho cả phép so sánh đơn và hai đầu khoảng giá mặc định; từng thanh chỉ cập nhật trường draft tương ứng, dùng chung bộ ánh xạ BigInt và không gọi HTTP khi kéo.
