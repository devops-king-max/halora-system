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
| @halora/admin | apps/admin | Web nhân viên, trang quản trị theo chức năng, component dùng chung và trạng thái xác thực |
| @halora/storefront | apps/storefront | Web khách hàng responsive, danh mục, giỏ, đặt hàng và tài khoản |
| @halora/api | apps/api | HTTP API, nghiệp vụ, quyền/sở hữu, kho, thu/hoàn tiền, báo cáo và file |
| @halora/api-client | packages/api-client | TypeScript ESM client, types, refresh và Idempotency-Key cho hai web |

Danh sách package được khai báo tại [pnpm-workspace.yaml](../../pnpm-workspace.yaml). Lệnh dev build API client trước rồi chạy API và hai web. Thay code client cần build lại package để ứng dụng sử dụng đầu ra mới.

## Backend: Controller–Service–Database

[AppModule](../../apps/api/src/app.ts) đăng ký một ApiController và các service dùng chung cơ chế dependency injection của NestJS. Hiện chưa tách từng nhóm nghiệp vụ thành NestJS module độc lập và chưa có tầng Repository riêng. Service truy cập dữ liệu trực tiếp qua Database.

| Nhóm | Trách nhiệm và lưu ý |
|---|---|
| core | Cấu hình, lỗi, OpenAPI/validation, route registry, pool, transaction theo AsyncLocalStorage và audit |
| auth | STAFF/CUSTOMER, đăng nhập, phiên, mật khẩu, JWT, refresh/reset và quyền |
| catalog | CRUD hàng hóa và các tài nguyên quản trị, hồ sơ/tài khoản, cung ứng và cấu hình khuyến mãi; phạm vi hiện rộng hơn tên thư mục |
| commerce | Hồ sơ khách, địa chỉ/giỏ, tính giá, quote, đơn hàng và thu/hoàn tiền |
| inventory | Tồn có thể mua, bút toán kho, phiếu nhập/điều chỉnh và hóa đơn |
| reports | Dashboard, truy vấn báo cáo và so sánh kỳ |
| files | Upload ảnh, lưu file, xuất chứng từ PDF và báo cáo PDF/XLSX |

Luồng request:

1. ApiController tìm operation theo hợp đồng OpenAPI và handler đã đăng ký.
2. Kiểm tra path/query/header/body; xác thực principal, realm và quyền endpoint.
3. Với mutation ngoài auth, mở transaction chung; nếu có Idempotency-Key hợp lệ, kiểm tra fingerprint và kết quả đã ghi nhận.
4. Handler/service kiểm tra sở hữu, version, trạng thái và quy tắc nghiệp vụ; truy vấn SQL qua Database. Nghiệp vụ kho/voucher dùng khóa phù hợp khi cạnh tranh.
5. Ghi kết quả idempotency khi áp dụng, commit hoặc rollback; đóng gói JSON, 204 hoặc file. Exception filter chuẩn hóa lỗi.

Auth tự quản lý một số ranh giới transaction để việc thu hồi phiên khi refresh replay vẫn được commit. Một số kiểm tra như readiness và idempotency nằm trực tiếp ở controller; ranh giới phân tầng hiện là cách tổ chức trách nhiệm thực tế, không phải tách biệt tuyệt đối giữa mọi lớp.

[core/contract.ts](../../apps/api/src/core/contract.ts) đọc OpenAPI và dựng validator. Controller đối chiếu handler thiếu/thừa khi khởi động. Response validation có thể bật bằng VALIDATE_RESPONSES; types của client được duy trì cùng hợp đồng, không mặc định coi là được sinh tự động.

## Frontend và phiên đăng nhập

Danh sách hóa đơn giữ ID đang chọn trong state để mở Ant Design Modal ngay khi bấm hàng, không đổi route hoặc bộ lọc. `InvoiceDetailContent` dùng chung query API client và các mutation được phân quyền cho popup/trang trực tiếp; `InvoiceReceipt` chỉ trình bày snapshot dưới dạng phiếu bán hàng, không dùng bảng dữ liệu chi tiết hoặc tự tính lại giá/tổng tiền. Không đổi API, schema hoặc quy trình lập/ghi nhận hóa đơn.

Admin tổ chức pages theo chức năng, components/common và components/layout cho phần dùng lại, context cho auth, utils cho định dạng/form và router cho điều hướng. Storefront gom chức năng vào catalog.tsx, commerce.tsx, account.tsx, auth.tsx và các file UI liên quan. Hai ứng dụng dùng React Router, TanStack Query và API client chung.

Danh sách sản phẩm quản trị bổ sung số lượng tồn thực tế và đơn giá theo SKU. TanStack Query tải các trang biến thể qua API client cho từng sản phẩm đang hiển thị, tổng hợp tồn và khoảng giá chỉ để trình bày; backend vẫn quyết định giá giao dịch và kiểm soát tồn. Cache tổng hợp nằm dưới khóa biến thể của sản phẩm để được làm mới khi sửa SKU; lỗi tải không thay bằng số 0. Không thêm cột database hoặc thay DTO/API trong thay đổi giao diện này.

Access token ở bộ nhớ; refresh token trong cookie HttpOnly riêng STAFF/CUSTOMER. CUSTOMER web gửi sessionTransport COOKIE. Storefront dùng Web Locks điều phối refresh nhiều tab. Không lưu dữ liệu nghiệp vụ hoặc refresh token trong localStorage; marker lần đặt chưa rõ kết quả không chứa payload/token.

Giá trên thẻ sản phẩm storefront dùng `discountedPriceFrom` và `discountedPriceTo` từ API catalog. Backend tính hai đầu khoảng giá theo một đơn vị của toàn bộ SKU ACTIVE sau khuyến mãi PRODUCT, kể cả SKU hết hàng; không tính ưu đãi theo đơn/voucher. Cùng giá hiển thị một mức, không có SKU ACTIVE hiển thị chưa có giá bán. Chi tiết chưa chọn SKU dùng cùng khoảng giá; khi chọn thì hiển thị giá/tổng dòng của SKU với số lượng hiện tại.

## Dữ liệu và tích hợp

Sơ đồ [use case và chỉ mục quyền](use-cases.md) đối chiếu 12 nhóm chức năng với tác nhân thực tế trong source. File [halora-models.drawio](halora-models.drawio) thêm một tab `Use case Halora` vào bản database trên Drive, giữ nguyên tab database hiện có; 82 use case/tác vụ được chia thành 12 khung trên cùng tab để đọc theo chức năng. Tác nhân nhân viên theo ADMIN/SALES/WAREHOUSE/ACCOUNTANT, khách truy cập, khách hàng và SMTP; không tự suy ra quyền theo chức vụ hoặc vẽ tích hợp thanh toán/giao hàng chưa tồn tại. Kiểm chứng artifact và giới hạn môi trường ghi trong tài liệu use case.

Database dùng PostgreSQL 18 và SQL tham số hóa qua pg, không dùng ORM. Database.transaction chia sẻ client hiện hành bằng AsyncLocalStorage để các service trong cùng thao tác ghi nhận chung transaction. Có snapshot đọc phù hợp cho báo cáo/quote theo từng luồng.

Nguồn SQL chính thức duy nhất là [schema.sql](../../database/schema.sql). Khởi tạo dùng transaction, khóa advisory và checksum SHA-256 lưu tại pgmigrations. Cùng baseline chạy lại không sửa dữ liệu; nguồn/baseline khác bị từ chối. Bootstrap quản trị là lệnh riêng. Thay schema database đang sử dụng cần quy trình chuyển đổi được phép riêng.

Ảnh thật lưu trong uploads; database giữ metadata/liên kết media. SMTP phục vụ email reset. Chi tiết quy tắc tại [backend.md](backend.md), mô hình dữ liệu tại [database.md](database.md), hợp đồng tại [OpenAPI](../api/openapi.yaml).

## Triển khai và giới hạn xác minh

Compose bản build có db, migrate, api, admin, storefront và mailpit. Database dùng named volume; API có volume uploads. API chờ khởi tạo schema thành công, web chờ API healthy. Nginx phục vụ SPA và proxy API/media; healthcheck web kiểm tra HTML và readiness API.

Development có thể chạy trên host hoặc bằng Compose override. pnpm dev không tự khởi động PostgreSQL/SMTP, migrate, bootstrap hoặc chuyển dữ liệu giữa host và Docker. Hướng dẫn và cổng tại [operations.md](../handoff/operations.md).

Đợt cập nhật tài liệu ngày 21/10/2026 chỉ đối chiếu nguồn tĩnh và kiểm tra tài liệu; không chạy build/test nghiệp vụ, khởi động Docker hoặc kiểm tra runtime. Kết quả kiểm chứng cụ thể và lịch sử môi trường tại [verification.md](../handoff/verification.md).
