# HALORA — Đặc tả yêu cầu phần mềm (SRS)

| Thông tin | Nội dung |
|---|---|
| Tên hệ thống | Halora — Hệ thống quản lý và bán mỹ phẩm |
| Loại tài liệu | Software Requirements Specification (SRS) |
| Phiên bản tài liệu | 1.0 |
| Ngày cập nhật | 21/10/2026 — Asia/Ho_Chi_Minh |
| Phạm vi | Web quản trị, web khách hàng responsive, backend chung, một kho theo SKU |
| Căn cứ | Mã nguồn, OpenAPI và quy tắc nghiệp vụ hiện tại trong repository |
| Trạng thái | Đặc tả phục vụ phát triển, kiểm thử và nghiệm thu; kết quả kiểm chứng được ghi riêng |

## Mục lục

1. [Giới thiệu](#1-giới-thiệu)
2. [Mô tả tổng quan](#2-mô-tả-tổng-quan)
3. [Kiến trúc và tổ chức mã nguồn](#3-kiến-trúc-và-tổ-chức-mã-nguồn)
4. [Yêu cầu giao tiếp bên ngoài](#4-yêu-cầu-giao-tiếp-bên-ngoài)
5. [Yêu cầu chức năng](#5-yêu-cầu-chức-năng)
6. [Quy tắc nghiệp vụ](#6-quy-tắc-nghiệp-vụ)
7. [Yêu cầu dữ liệu](#7-yêu-cầu-dữ-liệu)
8. [Yêu cầu phi chức năng](#8-yêu-cầu-phi-chức-năng)
9. [Luồng nghiệp vụ và trạng thái](#9-luồng-nghiệp-vụ-và-trạng-thái)
10. [Tiêu chí nghiệm thu và truy vết](#10-tiêu-chí-nghiệm-thu-và-truy-vết)
11. [Triển khai và vận hành](#11-triển-khai-và-vận-hành)
12. [Tham chiếu và quản lý thay đổi](#12-tham-chiếu-và-quản-lý-thay-đổi)

## 1. Giới thiệu

### 1.1. Mục đích và đối tượng

Tài liệu xác định phạm vi, tác nhân, yêu cầu chức năng, yêu cầu phi chức năng, dữ liệu và quy tắc nghiệp vụ của Halora. Đây là cơ sở thống nhất hành vi hệ thống, xây dựng trường hợp kiểm thử và đối chiếu nghiệm thu cho giảng viên/người đánh giá, chủ cửa hàng, nhóm phát triển, kiểm thử và vận hành.

Phần kiến trúc mô tả triển khai đang có để liên hệ yêu cầu với code. Chi tiết request/response lấy từ [OpenAPI](docs/api/openapi.yaml); cấu trúc database chính thức lấy từ [schema.sql](database/schema.sql).

### 1.2. Phạm vi

Halora hỗ trợ quản lý cửa hàng mỹ phẩm và mua hàng qua website. Phiên bản hiện tại gồm 12 nhóm chức năng: tài khoản và phân quyền, khách hàng, loại sản phẩm, sản phẩm và biến thể, giỏ hàng, đơn hàng, khuyến mãi, hóa đơn, nhân viên, nhập hàng, nhà cung cấp và báo cáo. Thương hiệu, ảnh, banner, tồn kho, thu tiền và hoàn tiền hỗ trợ các nhóm này.

Hệ thống quản lý một kho theo biến thể/SKU. Thanh toán COD hoặc chuyển khoản do nhân viên đối soát; giao hàng cập nhật thủ công. Hóa đơn chỉ lập từ đơn hoàn tất. Web khách hàng responsive là nền tảng nghiệm thu hiện tại.

Ngoài phạm vi: app native, nhiều kho, cổng thanh toán tự động, tích hợp hãng vận chuyển, hóa đơn điện tử kết nối cơ quan thuế, PWA/offline, thông báo đẩy và render sản phẩm phía server phục vụ SEO.

### 1.3. Thuật ngữ và quy ước

| Thuật ngữ | Ý nghĩa |
|---|---|
| SKU | Mã nghiệp vụ của biến thể; đơn vị quản lý giá và tồn kho |
| STAFF / CUSTOMER | Hai miền xác thực nhân viên và khách hàng |
| RBAC | Kiểm soát truy cập theo vai trò cố định và quyền riêng theo tài khoản STAFF |
| Snapshot | Bản chụp thông tin giao dịch, được bảo toàn theo quy tắc chứng từ |
| Quote | Báo giá backend tính; báo giá thanh toán có token và thời hạn |
| Idempotency-Key | Khóa nhận diện một lần thao tác để gửi lại an toàn, chống ghi nhận lặp |
| Version | Phiên bản bản ghi dùng phát hiện cập nhật đồng thời |
| SPA | Ứng dụng web chạy phía trình duyệt, điều hướng trong cùng ứng dụng |
| RPO / RTO | Mức mất dữ liệu theo thời gian có thể chấp nhận / thời gian mục tiêu để khôi phục dịch vụ |
| FR / BR / DR / NFR / AC | Yêu cầu chức năng / quy tắc nghiệp vụ / dữ liệu / phi chức năng / tiêu chí nghiệm thu |

Các yêu cầu dùng từ **phải** là bắt buộc trong phạm vi tương ứng. Mã yêu cầu dùng truy vết, độc lập mã nghiệp vụ. Tiêu chí nghiệm thu là kết quả cần đạt, không đồng nghĩa đã kiểm thử thành công trong mọi môi trường.

## 2. Mô tả tổng quan

### 2.1. Bối cảnh và tác nhân

Web quản trị phục vụ nhân viên; web khách hàng phục vụ tra cứu, mua hàng và quản lý thông tin cá nhân. Hai web dùng chung API và PostgreSQL. Backend quyết định quyền/sở hữu, giá, ưu đãi, phí giao hàng, trạng thái chứng từ, thu/hoàn tiền và tồn kho.

| Tác nhân | Trách nhiệm |
|---|---|
| Khách truy cập | Xem hàng hóa, tìm kiếm và đăng ký |
| CUSTOMER — Khách hàng | Quản lý hồ sơ/địa chỉ/giỏ, đặt và theo dõi đơn của mình |
| ADMIN — Quản trị viên | Quản trị hệ thống, cấp STAFF và gán vai trò |
| SALES — Bán hàng | Quản lý khách hàng và xử lý đơn theo quyền |
| WAREHOUSE — Kho | Quản lý hàng hóa, cung ứng, nhập hàng và kho theo quyền |
| ACCOUNTANT — Kế toán | Đối soát thu/hoàn, hóa đơn và báo cáo theo quyền |
| Người vận hành | Cấu hình, khởi tạo, bootstrap, backup/restore và giám sát |
| SMTP | Nhận email khôi phục mật khẩu; Mailpit phục vụ cục bộ |

Bộ quyền chi tiết lấy từ schema.sql; bảng tác nhân không thay việc kiểm tra từng endpoint. Nhân viên có thể có nhiều vai trò. STAFF hoạt động chưa có vai trò vẫn được cấp CUSTOMER theo chính sách hiện tại.

### 2.2. Giả định và phụ thuộc

- Thao tác nghiệp vụ cần kết nối API; PostgreSQL/SMTP phải được cấu hình riêng khi chạy trên host.
- Nhân viên xác minh thu/chuyển/hoàn tiền thực tế trước khi ghi nhận kết quả đối soát.
- Web khách hàng cần Web Locks trong secure context để điều phối phiên nhiều tab; HTTP phát triển dùng localhost.
- Dữ liệu nhập qua thao tác có quyền. Theo yêu cầu ngày 22/10/2026, schema.sql hiện kèm dữ liệu thực tế đã nhập trên web để phục hồi vào database trống; không dùng bộ seed giả hoặc mật khẩu mặc định. Tệp ảnh cần volume uploads tương ứng.

## 3. Kiến trúc và tổ chức mã nguồn

### 3.1. Phong cách kiến trúc

Halora sử dụng **client–server với ba lớp logic: giao diện, xử lý nghiệp vụ và dữ liệu**. Hai frontend giao tiếp backend bằng REST API. Backend là **monolith phân tầng**, chia service theo nhóm nghiệp vụ. Mã nguồn được tổ chức trong **monorepo bằng pnpm workspace**.

Ba lớp logic không bắt buộc tương ứng ba container. Hai web có thể triển khai riêng; các service backend chạy chung một ứng dụng API và dùng chung database.

```mermaid
flowchart TB
    A["Web quản trị — React SPA"] --> C["API client TypeScript dùng chung"]
    B["Web khách hàng — React SPA"] --> C
    C -->|"REST /api/v1"| D["ApiController + hợp đồng + xác thực/quyền"]
    subgraph API["Backend NestJS — một monolith"]
        D --> E["Service theo nhóm nghiệp vụ"]
        E --> F["Database — pg và transaction"]
    end
    F --> G[("PostgreSQL 18")]
    E --> H["SMTP — khôi phục mật khẩu"]
    E --> I["Kho file uploads"]
```

### 3.2. Cấu trúc repository

```text
halora-system/
├── frontend/               # FE — giao diện người dùng
│   ├── admin/src/          # Web quản trị: pages, components, context, utils, router
│   └── storefront/src/     # Web khách hàng: catalog, commerce, account, auth
├── backend/                # BE — máy chủ
│   └── api/
│       ├── src/
│       │   ├── main.ts     # Điểm khởi động
│       │   ├── app/        # Khởi tạo NestJS, middleware, ApiController
│       │   ├── core/       # Hạ tầng: config, db, errors, registry, contract, crud
│       │   └── modules/    # Nghiệp vụ, mỗi nhóm một thư mục:
│       │       ├── auth/        đăng nhập, phiên, chính sách quyền
│       │       ├── accounts/    tài khoản, vai trò, phân quyền
│       │       ├── employees/   nhân viên
│       │       ├── customers/   khách hàng, hồ sơ, địa chỉ
│       │       ├── catalog/     loại sản phẩm, thương hiệu, sản phẩm, biến thể, banner
│       │       ├── suppliers/   nhà cung cấp
│       │       ├── promotions/  khuyến mãi, voucher, tính ưu đãi
│       │       ├── cart/        giỏ hàng
│       │       ├── orders/      đơn hàng, báo giá, thanh toán
│       │       ├── inventory/   tồn kho, phiếu nhập, điều chỉnh, hóa đơn
│       │       ├── reports/     dashboard, báo cáo, xuất file
│       │       └── files/ insights/ assistant/
│       ├── scripts/        # Lệnh db:init, bootstrap, backup, export schema
│       └── test/           # Unit và integration test
├── packages/api-client/    # API client và kiểu dữ liệu dùng chung (FE + BE)
├── database/schema.sql     # SQL chính thức duy nhất
├── docs/
│   ├── api/                # OpenAPI
│   ├── architecture/       # Kiến trúc, ERD, từ điển dữ liệu
│   └── handoff/            # Mapping, vận hành, kiểm chứng
└── infra/                  # Dockerfile, Nginx, script cấu hình
```

### 3.3. Phân tầng backend

| Thành phần | Trách nhiệm | Vị trí |
|---|---|---|
| Controller | Nhận request, hợp đồng, xác thực/quyền, điều phối transaction/idempotency và response | [api.controller.ts](backend/api/src/app/api.controller.ts) |
| Service | Nghiệp vụ, đăng ký handler vào registry và phối hợp nghiệp vụ | Mỗi nhóm nghiệp vụ một thư mục trong `backend/api/src/modules`; bảng CRUD quản trị khai báo tài nguyên và hook cho [core/crud.ts](backend/api/src/core/crud.ts) |
| Database | SQL tham số hóa, pool, transaction và audit | [core/db.ts](backend/api/src/core/db.ts) |
| Hạ tầng chung | OpenAPI/validation, registry, CRUD chung, cấu hình và chuẩn hóa lỗi | `backend/api/src/core` |

Hiện tại một AppModule đăng ký service và một ApiController điều phối endpoint qua registry. Service gọi trực tiếp Database; chưa có Repository riêng. Các nhóm nghiệp vụ là thư mục/service, chưa tách thành NestJS module độc lập. Tên phù hợp là **Controller–Service–Database trong backend monolith phân tầng**.

### 3.4. Frontend và API client

Admin chia trang theo chức năng trong `pages`, component trong `components`, xác thực trong `context`, tiện ích trong `utils`. Storefront gom chức năng vào `catalog.tsx`, `commerce.tsx`, `account.tsx`, `auth.tsx` và các file giao diện liên quan. Cả hai dùng React Router điều hướng, TanStack Query tải/cache dữ liệu server.

Web gọi API qua `@halora/api-client`: TypeScript ESM, nhóm phương thức theo tài nguyên, types, refresh và Idempotency-Key. OpenAPI là hợp đồng tích hợp; types được duy trì đồng bộ với hợp đồng.

### 3.5. Công nghệ và triển khai

| Thành phần | Công nghệ |
|---|---|
| Workspace | TypeScript, pnpm 11.25.0, lockfile quản lý trong Git |
| Admin | React 18, Vite 6, Ant Design 5, React Router 6, TanStack Query; có React Hook Form/Zod |
| Storefront | React 18, Vite 6, React Router, TanStack Query, React Hook Form/Zod, CSS responsive |
| API | NestJS 11, Node.js 24, Express, pg, SQL trực tiếp |
| Database/hợp đồng | PostgreSQL 18, OpenAPI 3.0.3 |
| Vận hành | Docker Compose, Nginx, volume PostgreSQL/uploads, Mailpit |

Nginx phục vụ SPA và proxy API/media. Compose gồm db, migrate, api, admin, storefront, mailpit. Service migrate khởi tạo schema một lần, giữ tên để tương thích cấu hình. Chi tiết tại [kiến trúc hệ thống](docs/architecture/system.md).

## 4. Yêu cầu giao tiếp bên ngoài

### 4.1. Giao diện người dùng

| Mã | Yêu cầu |
|---|---|
| UI-01 | Nội dung, trạng thái, validation và thông báo tiếng Việt; dùng **loại sản phẩm**. |
| UI-02 | Tiền VND, giờ Asia/Ho_Chi_Minh, code/SKU nhận diện đối tượng. |
| UI-03 | Phân biệt loading, lỗi/thử lại, rỗng thành công và có dữ liệu; chỉ báo thành công sau API thành công. |
| UI-04 | Responsive điện thoại/tablet/desktop; nhãn form, bàn phím và focus rõ ràng. |
| UI-05 | Hiển thị lỗi trường API, xử lý validation/version và giữ nội dung cần sửa khi phù hợp. |
| UI-06 | Web khách hàng và app có tìm kiếm nâng cao sản phẩm: nhiều loại/thương hiệu, khoảng giá sau ưu đãi, còn hàng trên cùng biến thể và loại trừ. Không hiện thuật ngữ logic kỹ thuật. Admin giữ tìm nhanh/lọc thường, đã gỡ tìm kiếm nâng cao. Chi tiết tại [tìm kiếm nâng cao](docs/handoff/advanced-search.md). |

### 4.2. API và tích hợp ngoài

| Nội dung | Quy định |
|---|---|
| Đường dẫn | Prefix /api/v1; /admin cho STAFF, /me cho CUSTOMER, /auth cho xác thực/hồ sơ; tài nguyên công khai theo OpenAPI |
| Dữ liệu | JSON camelCase; ID UUID string; tiền chuỗi số nguyên VND; lượng nguyên; enum chữ hoa; ngày giờ ISO 8601 |
| Phiên | Bearer access token, refresh cookie HttpOnly riêng STAFF/CUSTOMER |
| Kết quả | Envelope theo hợp đồng; danh sách data/meta; xóa có thể trả 204; xuất file nhị phân |
| Lỗi | Mã nghiệp vụ, thông báo, requestId, fieldErrors khi có; phân biệt validation, xác thực, quyền, xung đột, server/mạng |
| Đồng thời | version và Idempotency-Key theo hợp đồng thao tác |
| Tham chiếu | [OpenAPI](docs/api/openapi.yaml), Swagger /api/docs, [mapping](docs/handoff/screen-api-mapping.md) |

Backend đối chiếu đủ handler khi khởi động. Component không tự gọi HTTP ngoài API client hoặc truy cập PostgreSQL. SMTP phục vụ reset mật khẩu. Ảnh upload qua /admin/media, lưu uploads và gắn bằng media ID, không tự nhập URL ngoài. Xuất PDF hóa đơn/phiếu nhập; PDF/XLSX báo cáo.

## 5. Yêu cầu chức năng

### 5.1. Tài khoản và phân quyền

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-01 | Hệ thống phải cho khách hàng đăng ký, đăng nhập, đăng xuất và khôi phục phiên CUSTOMER; cung cấp luồng đăng nhập STAFF riêng cho nhân viên. |
| FR-02 | Người dùng được khôi phục mật khẩu qua email, đổi mật khẩu và cập nhật họ tên, email, điện thoại của chính mình. Form hồ sơ không cho sửa tên đăng nhập, vai trò hoặc trạng thái tài khoản. |
| FR-03 | STAFF đang hoạt động được cấp tài khoản CUSTOMER; chỉ ADMIN được cấp STAFF. Form tạo hồ sơ mới cùng tài khoản trong một transaction; mật khẩu khởi tạo dài 10–128 ký tự. |
| FR-04 | Hệ thống phải hỗ trợ xem, đổi trạng thái tài khoản theo quyền. Chỉ ADMIN chỉnh vai trò và quyền riêng với version tài khoản; thay đổi thực sự thu hồi phiên và bảo vệ ADMIN hoạt động cuối cùng. |

### 5.2. Khách hàng

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-05 | Nhân viên có quyền được tra cứu, lọc và xem hồ sơ khách hàng cùng lịch sử đơn hàng. |
| FR-06 | CUSTOMER được quản lý địa chỉ và chọn địa chỉ mặc định của mình; backend phải từ chối truy cập dữ liệu của người khác. |
| FR-07 | Hồ sơ lưu thành công phải cập nhật tên hiển thị; thay đổi hồ sơ hoặc địa chỉ không được làm đổi snapshot giao dịch cũ. |

### 5.3. Loại sản phẩm

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-08 | Nhân viên có quyền được thêm, xem, sửa, tìm kiếm, phân trang và quản lý trạng thái loại sản phẩm. |
| FR-09 | Khách được xem loại sản phẩm công khai. Hệ thống phải chặn xóa khi ràng buộc tham chiếu không cho phép và hỗ trợ ngừng hoạt động theo quy trình. |

### 5.4. Sản phẩm, biến thể, thương hiệu và ảnh

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-10 | Nhân viên có quyền được quản lý thương hiệu, sản phẩm, nội dung mô tả, trạng thái, sản phẩm nổi bật và biến thể/SKU. Danh sách sản phẩm hiển thị tổng tồn thực tế của các SKU và đơn giá bán hoặc khoảng giá khi SKU có nhiều mức giá. |
| FR-11 | Chọn “Không có biến thể” phải tạo sản phẩm cùng một SKU có giá bán đã nhập và tồn ban đầu bằng 0. Với sản phẩm nhiều biến thể, người dùng thiết lập từng SKU sau khi tạo sản phẩm. |
| FR-12 | Ảnh sản phẩm, thương hiệu phải được upload và gán bằng media ID, version. Ảnh đại diện đồng bộ trên danh sách, chi tiết, giỏ và báo giá, không đổi snapshot giao dịch cũ. |
| FR-13 | Khách được tìm kiếm, lọc, sắp xếp, phân trang và xem chi tiết sản phẩm/SKU, giá do backend tính và lượng có thể mua. Thẻ sản phẩm hiển thị khoảng giá thấp nhất–cao nhất sau khuyến mãi sản phẩm của các SKU đang hoạt động; cùng giá hiển thị một mức. |
| FR-14 | Hệ thống phải hỗ trợ quản lý banner theo quyền, hiển thị theo cấu hình và chỉ dùng ảnh thật. |

### 5.5. Giỏ hàng

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-15 | CUSTOMER được thêm SKU, sửa số lượng, xóa dòng và chọn mặt hàng để mua; giỏ phải lưu tại backend theo chủ sở hữu. |
| FR-16 | Backend phải kiểm tra lượng cộng dồn và lượng có thể mua của SKU; cập nhật giỏ không giữ hoặc trừ kho. |
| FR-17 | Khách được áp dụng, đổi, xóa voucher và lấy báo giá cho dòng đã chọn. Báo giá giỏ phải hiển thị đủ các khoản tiền và không giữ lượt voucher. |

### 5.6. Đơn hàng, giao hàng, thu và hoàn tiền

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-18 | Khách lấy báo giá theo mặt hàng, địa chỉ, phương thức thanh toán và voucher; đặt đơn với quoteToken còn hạn, khớp đầu vào và Idempotency-Key. |
| FR-19 | Khách được xem đơn, thông tin thu/hoàn tiền và lịch sử trạng thái thuộc sở hữu; được hủy đơn chờ xác nhận. |
| FR-20 | Nhân viên có quyền được tra cứu, sửa đơn chờ, xác nhận, giao hàng, hoàn tất hoặc hủy theo trạng thái; phải lưu lịch sử người thực hiện và thời điểm. |
| FR-21 | Xác nhận đơn phải kiểm tra tồn và xuất kho trong transaction; hủy đơn đã xác nhận hợp lệ phải hoàn kho đúng một lần. |
| FR-22 | Hệ thống hỗ trợ COD, chuyển khoản và nhân viên đối soát thu/hoàn tiền; không được thu vượt số còn phải trả hoặc hoàn vượt khoản đã thu. |
| FR-23 | Chỉ cho hoàn tất đơn đang giao đã thu đủ tiền. Hủy đơn có tiền thu thành công phải tạo nghĩa vụ hoàn để người có quyền xử lý. |

API có cập nhật đơn chờ của khách; giao diện sửa đơn chờ trên storefront chưa thuộc phạm vi nghiệm thu hiện tại. Web khách cung cấp đặt, xem và hủy đơn chờ.

### 5.7. Khuyến mãi và voucher

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-24 | Mỗi chương trình phải có đúng một loại PRODUCT, ORDER hoặc VOUCHER; hỗ trợ giảm phần trăm hoặc tiền cố định, điều kiện, thời gian, trạng thái, trần giảm và giới hạn lượt. |
| FR-25 | Voucher một mã phải lưu chương trình và mã nguyên tử trong một form. Mã tự đặt phải trim, chuẩn hóa hoa, dài 1–255 ký tự, unique không phân biệt hoa/thường; có lựa chọn cấp tự động. |
| FR-26 | Backend phải chọn ưu đãi sản phẩm tốt nhất mỗi dòng, một ưu đãi hóa đơn tốt nhất và tối đa một voucher; quản lý HELD/USED/RELEASED, chống vượt lượt khi đồng thời. |
| FR-27 | Hệ thống phải chặn đổi loại hoặc xóa cấu hình khi bị ràng buộc hay từng dùng; giữ lịch sử sử dụng và snapshot khi sửa cấu hình cho đơn mới. |

### 5.8. Hóa đơn

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-28 | Hóa đơn chỉ được lập từ đơn COMPLETED, lưu snapshot dòng hàng theo đơn giá gốc đã chốt và tính tổng tiền hàng. |
| FR-29 | Người có quyền được xem, tìm, sửa, xóa, làm mới dòng hóa đơn nháp và ghi nhận hóa đơn. Giao diện main–sub form: bấm bất kỳ vị trí nào trên dòng danh sách bên trái để hiện phiếu chi tiết bên phải, đánh dấu dòng đang chọn và không cần cuộn ngang; màn hình hẹp chuyển sang chi tiết có nút trở lại danh sách. Hóa đơn đã ghi nhận không sửa/xóa trực tiếp và không tác động kho. |
| FR-30 | Hệ thống phải xuất PDF hóa đơn có tiếng Việt và mã chứng từ; thể hiện giảm giá, phí giao hàng và số phải trả được theo dõi tại đơn hàng. |

### 5.9. Nhân viên

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-31 | Người có quyền được tra cứu, xem, cập nhật hồ sơ và trạng thái nhân viên; phân quyền tập trung theo vai trò và quyền riêng của tài khoản. |
| FR-32 | Form cấp STAFF phải nhập hồ sơ mới và cho chọn vai trò ngay hoặc gán sau; không dùng trường chức vụ tự do để quyết định quyền. |

### 5.10. Nhập hàng và kho

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-33 | Phiếu nhập nháp cho chọn nhà cung cấp, SKU đang cung ứng và số lượng; backend lấy giá báo đúng liên kết và lưu snapshot đơn giá, tổng tiền. |
| FR-34 | Chỉ ghi nhận phiếu mới cộng kho, giữ giá đã lưu trên phiếu và không cộng lần hai khi gửi lại yêu cầu. |
| FR-35 | Người có quyền được xem tồn thực tế, cảnh báo, lịch sử và lập/ghi nhận điều chỉnh có chứng từ; không chỉnh tồn qua form sản phẩm/SKU. |
| FR-36 | Hệ thống phải xuất PDF phiếu nhập; chứng từ đã ghi nhận không được sửa/xóa trực tiếp. |

### 5.11. Nhà cung cấp

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-37 | Người có quyền được thêm, xem, sửa, tìm kiếm, phân trang và quản lý trạng thái nhà cung cấp. |
| FR-38 | Hệ thống phải quản lý liên kết SKU, giá báo và trạng thái cung ứng; phiếu nhập chỉ chọn liên kết đang hoạt động của nhà cung cấp đã chọn. |

### 5.12. Báo cáo

| Mã | Yêu cầu bắt buộc |
|---|---|
| FR-39 | Dashboard có service/hợp đồng riêng, giữ chức năng hiện tại. Báo cáo & Thống kê gồm bốn bảng ma trận: tổng hợp, nhân viên, khách hàng và sản phẩm; thay hoàn toàn sáu báo cáo cũ, không giữ alias hoặc kỳ so sánh cũ. |
| FR-40 | Chỉ tính chứng từ POSTED: tổng thu theo tổng tiền hàng gốc hóa đơn và issuedAt; tổng chi theo phiếu nhập và postedAt; lợi nhuận = thu − chi, có thể âm. Chia kỳ ngày/tháng/quý/năm theo Asia/Ho_Chi_Minh; bảng theo đối tượng có tổng dòng/cột trên toàn tập trước phân trang, sản phẩm tổng hợp số lượng/thành tiền từ dòng chứng từ. |
| FR-41 | Đọc/Xuất XLSX đúng mẫu Halora và xuất PDF ma trận cùng phép tính/bộ lọc, đầy đủ kết quả tối đa 10.000 dòng. Đọc Excel tối đa 10 MB chỉ xem bản chụp, không ghi dữ liệu nghiệp vụ; kiểm tra cấu trúc/tổng/công thức/liên kết. Tiền lớn giữ chính xác, PDF chia kỳ và lặp tiêu đề, không cắt nội dung. Xem [báo cáo ma trận](docs/handoff/report-matrices.md). |

## 6. Quy tắc nghiệp vụ

| Mã | Quy tắc |
|---|---|
| BR-01 | Một kho theo SKU. availableQuantity = max(0, stockQuantity - lowStockThreshold); ngưỡng 0 cho mua hết tồn. |
| BR-02 | Giỏ/quote/đơn chờ không giữ kho; xác nhận kiểm tra lại lượng mua và xuất trong transaction. |
| BR-03 | Khách hủy PENDING_CONFIRMATION; nhân viên có quyền hủy PENDING_CONFIRMATION/CONFIRMED; hoàn kho đúng một lần nếu đã xuất. |
| BR-04 | Phiếu nhập/điều chỉnh nháp chưa đổi kho; số dư/bút toán cập nhật cùng transaction lúc ghi nhận. |
| BR-05 | Dòng nhập gửi variantId/quantity, không nhận unitCost từ client; lưu nháp lấy giá báo hiện hành, ghi nhận giữ snapshot. |
| BR-06 | Không sửa/xóa trực tiếp chứng từ ghi nhận; dữ liệu tham chiếu dùng ngừng hoạt động/hủy/điều chỉnh theo quy trình hỗ trợ. |
| BR-07 | Hóa đơn từ đơn hoàn tất, không đổi kho, tổng theo giá gốc; giảm giá/phí/tổng phải trả ở đơn. |
| BR-08 | Mỗi chương trình một loại; đổi khi chưa điều kiện/chưa từng dùng/chưa kết thúc; backend/FK chặn sai loại. |
| BR-09 | Sản phẩm tốt nhất từng dòng → một ưu đãi hóa đơn tốt nhất → tối đa một voucher → phí giao hàng; không giảm phí. |
| BR-10 | Voucher HELD khi đặt, USED khi xác nhận, RELEASED khi hủy hợp lệ; khóa/idempotency chống vượt/lặp lượt. |
| BR-11 | promotion_usage giữ cấu hình từng dùng kể cả đơn chờ sửa bỏ ưu đãi; sửa cấu hình không đổi snapshot chốt. |
| BR-12 | totalAmount = subtotalAmount - productDiscountAmount - orderDiscountAmount - voucherDiscountAmount + shippingFee; trần/giới hạn 0 khác null. |
| BR-13 | Không thu vượt còn phải trả, hoàn vượt đã thu hoặc ghi nhận lặp; hoàn tất chỉ khi đang giao/thu đủ. |
| BR-14 | Snapshot tên hàng/biến thể/giá/ưu đãi/địa chỉ/người liên quan giữ lịch sử khi đổi dữ liệu gốc. |
| BR-15 | Vai trò cố định và quyền riêng ALLOW/DENY; ADMIN toàn quyền, chỉ ADMIN chỉnh; CUSTOMER cố định; đổi quyền thực sự thu hồi phiên, giữ ADMIN cuối. |
| BR-16 | Bảng quản trị sắp mã/SKU tại API trước phân trang, so số để SP99 trước SP100; lịch sử kho theo thời gian, banner theo cấu hình. |
| BR-17 | Lỗi API báo lỗi/thử lại; không thay bằng rỗng, 0, ảnh/biểu đồ giả. |
| BR-18 | Không tự sinh dữ liệu giả/tài khoản/mật khẩu mặc định. Ngoại lệ được yêu cầu ngày 22/10/2026: schema.sql chứa bản chụp dữ liệu thật và tài khoản hiện có để phục hồi vào database trống; không nạp lại trên database đã có baseline. |

## 7. Yêu cầu dữ liệu

### 7.1. Nhóm dữ liệu

| Nhóm | Dữ liệu |
|---|---|
| Bảo mật | Tài khoản, nhân viên/khách, vai trò/quyền, phiên/reset token, audit |
| Hàng hóa | Loại sản phẩm, thương hiệu, sản phẩm/SKU, media/ảnh/banner |
| Mua hàng | Địa chỉ, giỏ/dòng, đơn/dòng, ưu đãi snapshot, lịch sử |
| Khuyến mãi | Chương trình, điều kiện sản phẩm/hóa đơn, voucher/lượt, sổ sử dụng |
| Kho/cung ứng | Nhà cung cấp/liên kết SKU, số dư/bút toán, phiếu nhập/điều chỉnh |
| Chứng từ/tiền | Hóa đơn/dòng, thu/hoàn, khóa chống lặp |

Chi tiết tại [database.md](docs/architecture/database.md), [ERD](docs/architecture/halora-erd.mmd), [từ điển dữ liệu](docs/architecture/data-dictionary.md).

### 7.2. Định danh, toàn vẹn và lưu trữ

| Mã | Yêu cầu |
|---|---|
| DR-01 | UUID làm khóa nội bộ; mã nghiệp vụ có tiền tố/số tối thiểu hai chữ số, bộ đếm riêng, không cắt sau 99. |
| DR-02 | Tiền tố TK/NV/KH/LSP/TH/SP/SKU/NCC/KM/VC/DH/PN/HD/DC, điều kiện KMSP/KMHD; mã tự động không DEMO/gạch nối. |
| DR-03 | Voucher ngoại lệ: BEAUTY01/WELCOME/SALE-10 sau chuẩn hóa; tự động VC01…; mã đã cấp không sửa. |
| DR-04 | PK/FK/unique/check phù hợp; không CHECK liên bảng tính tổng; tính tiền/số lượng chính xác. |
| DR-05 | API tiền chuỗi VND/lượng nguyên/ISO 8601; giờ Việt Nam; giữ phân biệt 0/false/null. |
| DR-06 | schema.sql là SQL chính thức duy nhất; khởi tạo transaction/khóa advisory, SHA-256 tại pgmigrations; từ chối baseline/nguồn khác. |
| DR-07 | Nghiệp vụ ở PostgreSQL qua backend, không localStorage/AsyncStorage/JSON database; test dùng database ngẫu nhiên riêng, xóa sau test. |
| DR-08 | Dữ liệu test theo yêu cầu không gắn nhãn “mẫu”/Demo vào nội dung/snapshot; không đổi username/email/mã/số tiền để đổi nhãn. |

Sao lưu database và uploads để phục hồi đồng bộ; secrets/backup ngoài Git. Restore thử database riêng, không ghi đè vận hành. Lịch backup, thời hạn lưu, RPO/RTO và quy trình xóa cần chủ hệ thống chốt trước triển khai thật; repository chưa quy định ngưỡng.

## 8. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu/cách đối chiếu |
|---|---|---|
| NFR-01 | Mật khẩu | Mật khẩu phải băm Argon2id, refresh token lưu hash tại server; không lưu hai giá trị này dạng rõ. |
| NFR-02 | Phiên web | Access token ở bộ nhớ, refresh token trong cookie HttpOnly riêng từng realm. CUSTOMER web dùng COOKIE, không nhận refresh token trong JSON hoặc lưu trong localStorage. |
| NFR-03 | Vòng đời phiên | Theo triển khai hiện tại, access token có hạn 15 phút, refresh 30 ngày; phải xoay vòng, phát hiện replay và thu hồi phiên khi đổi/đặt lại mật khẩu hoặc thay đổi quyền liên quan. |
| NFR-04 | Truy cập | Backend phải kiểm tra realm, quyền và sở hữu; gọi API trực tiếp vẫn phải bị kiểm soát. |
| NFR-05 | HTTP | Triển khai thật dùng HTTPS, cookie Secure, CORS origin tin cậy, kiểm tra Origin/Fetch Metadata cho luồng cookie, header bảo vệ và giới hạn tần suất xác thực/upload. |
| NFR-06 | SQL | Giá trị truy vấn phải được tham số hóa; tên bảng/cột động từ danh sách cho phép; cập nhật kho và tiền phải nguyên tử. |
| NFR-07 | Tin cậy | Gửi lại thao tác không tạo đơn, bút toán, thu/hoàn hoặc lượt ưu đãi trùng; version cũ phải bị từ chối thay vì ghi đè âm thầm. |
| NFR-08 | Lỗi | Phải phân biệt lỗi mạng, hết phiên, thiếu quyền, validation và version; có thử lại/tải mới; rỗng hoặc 0 chỉ từ dữ liệu API thành công. |
| NFR-09 | Tương thích | Kiểm tra responsive desktop/điện thoại, tải route trực tiếp, refresh và back/forward; Safari hoặc thiết bị thật cần bằng chứng kiểm chứng riêng. |
| NFR-10 | Giới hạn | Phân trang theo hợp đồng, thông thường tối đa 100 dòng/trang, bản xuất tối đa 10.000 dòng; không tải toàn bộ dữ liệu lớn chỉ để phân trang giao diện. |
| NFR-11 | Quan sát | Log phải có requestId, route, status, thời gian; cung cấp health/readiness; không ghi mật khẩu, token hoặc cấu hình bí mật. |
| NFR-12 | Bảo trì | Thay đổi hợp đồng phải đồng bộ client, bên sử dụng và mapping; giữ cấu trúc giao diện Antigravity và thuật ngữ đã thống nhất. |
| NFR-13 | Kiểm thử | Dùng database PostgreSQL tên ngẫu nhiên riêng; chạy trình duyệt/SMTP khi có môi trường; báo rõ skipped và không xem là đạt. |
| NFR-14 | Vận hành | Secrets ngoài Git/build context; khởi động không reset database, xóa volume hoặc tự nâng cấp schema đang dùng; bootstrap và chuyển đổi phải là bước riêng. |

Chưa có SLA uptime, ngưỡng độ trễ, số người dùng đồng thời hoặc kiểm thử tải được phê duyệt. Cần chốt cùng cấu hình máy/tập dữ liệu trước nghiệm thu hiệu năng; build/typecheck không chứng minh khả năng chịu tải.

## 9. Luồng nghiệp vụ và trạng thái

### 9.1. Mua hàng

1. Khách xem SKU, đăng nhập, chọn giỏ/địa chỉ/phương thức/voucher.
2. Backend quote; khách xác nhận, đặt với quoteToken/Idempotency-Key.
3. Backend lưu đơn chờ/snapshot, giữ lượt voucher trong transaction; chưa trừ kho.
4. Nhân viên xác nhận: kiểm tra tồn/xuất kho/dùng lượt trong transaction.
5. Giao hàng/đối soát, thu đủ mới hoàn tất; lập hóa đơn từ đơn hoàn tất.

```mermaid
stateDiagram-v2
    [*] --> PENDING_CONFIRMATION: Đặt hàng
    PENDING_CONFIRMATION --> CONFIRMED: Xác nhận / xuất kho
    PENDING_CONFIRMATION --> CANCELLED: Khách hoặc nhân viên hủy
    CONFIRMED --> SHIPPING: Giao hàng
    CONFIRMED --> CANCELLED: Nhân viên hủy / hoàn kho
    SHIPPING --> COMPLETED: Thu đủ / hoàn tất
    COMPLETED --> [*]
    CANCELLED --> [*]
```

Nhãn giao diện lần lượt: Chờ xác nhận, Đã xác nhận, Đang giao hàng, Hoàn tất, Đã hủy.

### 9.2. Nhập hàng

1. Chọn nhà cung cấp/SKU có liên kết hoạt động, nhập lượng.
2. Backend lấy giá báo hiện hành, lưu DRAFT/snapshot.
3. Đổi nhà cung cấp phải bỏ SKU cũ/nạp liên kết đúng.
4. Ghi nhận kiểm tra phiếu, cập nhật tồn/bút toán, chuyển POSTED cùng transaction, giữ giá snapshot.
5. Gửi lại không cộng kho thêm; POSTED không sửa/xóa trực tiếp.

### 9.3. Trạng thái khác và ngoại lệ

| Đối tượng | Trạng thái |
|---|---|
| Tài khoản | ACTIVE, LOCKED, INACTIVE |
| Thu tiền | PENDING, SUCCEEDED, FAILED, CANCELLED |
| Hoàn tiền | PENDING, SUCCEEDED, FAILED |
| Chứng từ — enum chung | DRAFT, POSTED, CANCELLED; thao tác tùy loại và API hỗ trợ |
| Khuyến mãi | DRAFT, ACTIVE, PAUSED, ENDED |
| Lượt voucher | HELD, USED, RELEASED |

Enum là miền giá trị, không cho chuyển tùy ý; backend kiểm tra quyền/trạng thái/version/điều kiện. Thiếu tồn/hết lượt phải rollback; sai sở hữu/quyền không ghi nghiệp vụ. Quote hết hạn/đổi input phải lấy lại, xác nhận giá mới. Xung đột version phải tải mới.

Timeout chưa rõ kết quả đặt: gửi lại cùng payload/khóa. Reload mất trạng thái phải kiểm tra lịch sử trước đặt lại; marker trình duyệt không chứa payload/token. Hủy đơn có thu sinh nghĩa vụ hoàn; chỉ ghi SUCCEEDED sau đối soát hoàn thực tế.

## 10. Tiêu chí nghiệm thu và truy vết

### 10.1. Ma trận nghiệm thu

| Mã | Liên quan | Kịch bản/kết quả cần đạt |
|---|---|---|
| AC-01 | FR-01–04; BR-15; NFR-01–05 | Login/refresh/logout/đổi mật khẩu/role: không lộ refresh, chặn sai realm/quyền, thu hồi phiên đúng, giữ ADMIN cuối. |
| AC-02 | FR-05–07, FR-19 | Hai CUSTOMER không truy cập địa chỉ/giỏ/đơn nhau; sửa hồ sơ không đổi snapshot. |
| AC-03 | FR-08–14; DR-01–05 | CRUD/upload/tìm lọc đúng quyền; SKU mới tồn 0, ảnh thật đồng bộ, mã 99 trước 100. |
| AC-04 | FR-15–18; BR-01–02 | Tồn 50/ngưỡng 10: 40 hợp lệ, 41 bị chặn tại giỏ/quote/đặt/xác nhận; giỏ/đơn chờ không trừ kho. |
| AC-05 | FR-18–21; NFR-07 | Cùng khóa/payload chỉ một kết quả, khác payload bị từ chối; tranh SKU cuối không bán vượt. |
| AC-06 | FR-19–23; BR-03 | Xuất/hoàn kho đúng một lần; khách không hủy xác nhận; chỉ hoàn tất khi đang giao/thu đủ. |
| AC-07 | FR-24–27; BR-08–12 | Ba loại, %/cố định, tốt nhất, 0/null, mã/trùng/giới hạn; đồng thời không vượt lượt, snapshot giữ nguyên. |
| AC-08 | FR-22–23; BR-13 | Thu/hoàn lặp không tăng lần hai, không vượt giới hạn; hủy có thu tạo nghĩa vụ hoàn truy vết. |
| AC-09 | FR-28–30; BR-07 | Hóa đơn từ đơn hoàn tất, tổng gốc/không đổi kho/PDF Việt; POSTED không sửa/xóa. |
| AC-10 | FR-31–32; FR-03–04 | Chỉ ADMIN cấp STAFF, STAFF hoạt động cấp CUSTOMER; hồ sơ/tài khoản nguyên tử, quyền theo roleIds. |
| AC-11 | FR-33–38; BR-04–06 | SKU đúng NCC, client không quyết định giá, giá báo mới không đổi phiếu; ghi nhận một lần, điều chỉnh có bút toán, PDF đúng. |
| AC-12 | FR-39–41 | Ma trận khớp chứng từ POSTED và ranh giới ngày Việt Nam; thu/chi/lợi nhuận âm, tổng trước phân trang, snapshot và nhiều SKU đúng; Excel mở lại khớp/không ghi DB, PDF đủ trang/kỳ, chặn quá giới hạn; sáu endpoint cũ bị gỡ, dashboard giữ hoạt động. |
| AC-13 | UI-01–05; BR-17; NFR-08–09 | Mất API báo lỗi/thử lại, rỗng thật; responsive/route/back-forward/lỗi trường. |
| AC-14 | DR-06–08; BR-18; NFR-14 | Phục hồi SQL vào database trống, dữ liệu khớp nguồn; chạy lặp an toàn/baseline sai bị chặn; không tự sinh seed/admin; test/restore riêng. |
| AC-15 | NFR-10–13; mục 4.2 | Build/kiểu/test phù hợp; handler khớp; readiness khi có runtime; ghi môi trường/skipped. |

### 10.2. Phương pháp xác minh

| Nội dung | Lệnh/phương pháp |
|---|---|
| Build | `pnpm build` |
| Kiểu dữ liệu và lint | `pnpm typecheck`, `pnpm lint`; lint hiện là TypeScript, chưa có ESLint riêng |
| Nghiệp vụ | `pnpm test`; TEST_DATABASE_URL trên PostgreSQL 18 có quyền tạo database riêng |
| Trình duyệt và SMTP | HALORA_BROWSER_TEST=true, MAILPIT_TEST_URL khi có môi trường; kiểm tra web/API thật |
| Schema | `pnpm db:verify-schema` trên môi trường tách biệt |
| Compose | `docker compose config --quiet`; development: `docker compose -f compose.yaml -f compose.dev.yaml config --quiet` |
| Runtime | `docker compose ps -a`, kiểm tra `/api/v1/health`, `/api/v1/ready`, thao tác chức năng và đối chiếu dữ liệu |
| Tài liệu | Kiểm tra liên kết, mã yêu cầu, tính nhất quán và `git diff --check` |

Kết quả/ngày/môi trường/giới hạn ở [verification.md](docs/handoff/verification.md). Build/cấu hình không chứng minh container đang chạy; thiếu database/browser/SMTP phải báo chưa chạy/skipped.

## 11. Triển khai và vận hành

Cần Node.js 24, pnpm theo package.json, PostgreSQL 18 và SMTP; Docker là lựa chọn đóng gói. .env, mật khẩu/token, dump và .local/bootstrap-admin.env không commit. setup:local chỉ tạo cấu hình/thông tin ngẫu nhiên khi chưa có, không tạo tài khoản database; bootstrap riêng khi cần quản trị đầu tiên, không đổi mật khẩu đã có.

Sau khi chuẩn bị database/SMTP trên host:

```powershell
pnpm install --frozen-lockfile
pnpm setup:local
# Chỉnh .env; chỉ khởi tạo database trống phù hợp baseline.
pnpm db:init
# Khi cần quản trị lần đầu, chạy riêng: pnpm db:bootstrap
pnpm dev
```

Development: [admin](http://localhost:5173), [storefront](http://localhost:5174), [API](http://localhost:3000/api/v1). Lệnh dev không tự khởi động database/SMTP, migrate hoặc bootstrap. Hướng dẫn Docker, cổng, backup/restore và xử lý lỗi: [vận hành](docs/handoff/operations.md).

Nếu đăng nhập báo «Nguồn yêu cầu không được phép», kiểm tra `CORS_ORIGINS`/`STOREFRONT_ORIGIN` trong `.env` theo đúng địa chỉ đang mở (Docker storefront mặc định cổng 8082, development 5174), rồi tạo lại riêng API bằng `docker compose up -d --no-deps --wait api`. Xem [cách xử lý lỗi Origin](docs/handoff/operations.md#lỗi-nguồn-yêu-cầu-không-được-phép-khi-đăng-nhập).

Dừng bằng docker compose stop; không dùng docker compose down --volumes xử lý lỗi mặc định. Không reset database lúc khởi động. Nguồn/baseline SQL khác phải bị từ chối; thay schema đang dùng cần backup/quy trình chuyển đổi được phép riêng. PostgreSQL host và volume Docker độc lập, không tự đồng bộ dữ liệu/ảnh.

### Chạy Halora Mobile với Expo và Docker

`halora-mobile` là ứng dụng khách hàng Expo SDK 58, liên kết dự án [springle102s-team/halora-system](https://expo.dev/accounts/springle102s-team/projects/halora-system). Mobile gọi API `/api/v1`; chỉ backend truy cập PostgreSQL. Chi tiết tại [hướng dẫn mobile Docker](halora-mobile/docs/docker.md).

Sau khi đăng nhập Expo CLI bằng tài khoản có quyền vào nhóm, mở Docker Desktop. Mọi lần khởi động/rebuild toàn hệ thống tại root dùng duy nhất lệnh cố định:

```powershell
pnpm docker:rebuild
```

Script dùng `compose.yaml` + `compose.mobile.yaml`, giữ named volume PostgreSQL/uploads, mở API cổng 3000 và Expo Metro cổng 8084 trên IP tự nhận (ưu tiên Wi-Fi, sau đó Ethernet). Database không publish cổng ra Windows. Điện thoại cùng Wi-Fi mở `exp://<IP>:8084` bằng Expo Go; iPhone đăng nhập cùng tài khoản Expo CLI. Lệnh luôn build lại từ source hiện tại và chờ healthcheck/readiness; không cần nhập IP hoặc thêm cờ ở những lần sau. Start/Restart container riêng không cập nhật image. Expo Metro phục vụ app phát triển; không tạo APK/IPA hay phát hành lên Store.

Source trên Windows được đồng bộ mỗi giây vào filesystem Linux trong container để Metro nhận thay đổi và Fast Refresh. UUID checkout dùng Expo core thay cho import ExpoCrypto gây lỗi nạp app trên Android; Idempotency-Key và SecureStore giữ nguyên quy trình hiện có. Chi tiết và kết quả kiểm tra tại tài liệu mobile.

Banner đầu trang chủ mobile dùng `GET /api/v1/banners` qua API client và repository Catalog. Hiển thị ảnh/tiêu đề/phụ đề từ quản trị, giữ thứ tự API, có nút chuyển khi nhiều banner và làm mới khi quay về Home. API rỗng thì ẩn, lỗi tải có thử lại; không dùng nội dung banner hardcode thay dữ liệu chưa tải được.

## 12. Tham chiếu và quản lý thay đổi

| Tài liệu | Vai trò |
|---|---|
| [AGENTS.md](AGENTS.md) | Quy ước và nghiệp vụ phải bảo toàn |
| [OpenAPI](docs/api/openapi.yaml) | Endpoint/input-output/kiểu/lỗi |
| [Kiến trúc](docs/architecture/system.md), [backend](docs/architecture/backend.md) | Code/trách nhiệm/nghiệp vụ |
| [Database](docs/architecture/database.md), [ERD Mermaid](docs/architecture/halora-erd.mmd), [ERD draw.io một tab](docs/architecture/halora-erd.drawio), [từ điển](docs/architecture/data-dictionary.md) | Mô hình dữ liệu |
| [Use case](docs/architecture/use-cases.md), [draw.io database và use case](docs/architecture/halora-models.drawio) | 12 nhóm chức năng, tác nhân, quyền và quan hệ include/extend; use case ở tab mới, giữ nguyên tab database |
| [Mapping](docs/handoff/screen-api-mapping.md), [frontend](docs/handoff/frontend-handoff.md) | Màn hình/thao tác/tích hợp |
| [Form quản trị](docs/handoff/admin-form-validation.md) | Validation/trường tùy chọn |
| [Khuyến mãi](docs/handoff/promotion-checkout.md), [voucher](docs/handoff/voucher-program-form.md) | Ưu đãi/cấu hình |
| [Database baseline](docs/handoff/database-consolidation.md) | Khởi tạo SQL |
| [Vận hành](docs/handoff/operations.md), [kiểm chứng](docs/handoff/verification.md) | Cài/chạy/backup/bằng chứng |

Thay yêu cầu phải cập nhật mã yêu cầu và AC liên quan. Đổi hợp đồng phải đồng bộ OpenAPI/client/bên sử dụng/mapping cùng thay đổi. Đổi database đang dùng có kế hoạch chuyển đổi riêng, không áp lại toàn bộ schema.

| Phiên bản | Ngày | Nội dung |
|---|---|---|
| 1.0 | 21/10/2026 | Viết README thành SRS, thêm kiến trúc theo code, mã yêu cầu và ma trận nghiệm thu; tách vận hành. |
| 1.1 | 22/10/2026 | Theo yêu cầu đã làm rõ, xuất cấu trúc và dữ liệu thực tế từ PostgreSQL Docker vào database/schema.sql; kiểm tra phục hồi, đối chiếu 340 bản ghi trên 41 bảng và chạy lại bộ cài an toàn trên database thử riêng. |

### Icon điều hướng mobile

Home mobile dùng nút kính lúp và giỏ hàng bằng icon. Thanh dưới có bốn tab icon phía trên, tên tiếng Việt phía dưới; giữ badge số lượng và trạng thái đang chọn. Xem [README mobile](halora-mobile/README.md) và [kiến trúc mobile](halora-mobile/docs/architecture.md).

### Tìm kiếm sản phẩm trong bộ nhớ

Hai web và app tải đủ danh sách sản phẩm qua API rồi dùng lại trong RAM để tìm theo tên, mã, SKU và thương hiệu. Gõ từ khóa, bấm Tìm, lọc và chuyển trang không gọi lại API danh sách. Cache mới 5 phút, giữ 30 phút sau khi không sử dụng; có Làm mới và xử lý lỗi tải đầy đủ. API vẫn kiểm tra giá/tồn khi thực hiện nghiệp vụ. Xem [hướng dẫn và vị trí truy vấn SQL](docs/handoff/product-memory-search.md).

### Phân quyền tài khoản — 05/11/2026

Màn `/roles` dùng danh sách và chi tiết; bấm bất kỳ ô nào trên dòng tài khoản hoặc dùng Enter/Space để mở chi tiết, gán nhiều vai trò cùng quyền riêng Kế thừa/Cho phép/Chặn; ADMIN luôn toàn quyền. Nhân viên và Tài khoản mở cùng màn chỉnh. API tính quyền có hiệu lực, lưu có version và thu hồi phiên khi cấu hình thực sự thay đổi. Xem [hướng dẫn phân quyền và chuyển đổi database](docs/handoff/account-access.md). Lệnh chuyển đổi riêng: `pnpm db:upgrade-account-access`; không chạy tự động trong khởi động.

### Toán tử giá web khách hàng và app — 05/11/2026

Tìm kiếm nâng cao hỗ trợ >, <, >=, <=, =, ≠ và Trong khoảng. Dùng chung API client 1.0.4, so sánh giá sau ưu đãi bằng BigInt trên cùng SKU với điều kiện còn hàng. URL minPrice/maxPrice cũ giữ tương thích; phép đơn dùng priceOperator/priceValue ở client. Không đổi database hay thêm request danh sách khi chọn bộ lọc. Xem [hướng dẫn](docs/handoff/advanced-search.md).

### Thanh trượt giá so sánh — 05/11/2026

Web khách hàng và app có thanh trượt bên dưới ô Giá cần so sánh, đồng bộ hai chiều và vẫn nhập tay được. Chế độ mặc định Trong khoảng cũng có thanh trượt riêng cho Giá thấp nhất và Giá cao nhất. Giới hạn ban đầu lấy từ giá SKU trong snapshot; nhập cao hơn sẽ mở rộng khoảng kéo, giữ chính xác số tiền. Kéo chỉ đổi bản soạn; bấm Áp dụng mới lọc danh sách. API client 1.0.5 dùng BigInt cho số tiền; không đổi API/database.


### Gợi ý và trợ lý AI — 08/11/2026

Web khách hàng có mục "Gợi ý cho bạn" (trang chủ, cần đăng nhập), "Sản phẩm liên quan" (chi tiết sản phẩm) và trang Trợ lý (`/assistant`, gọi `POST /me/assistant/chat`). Web quản trị có trang Gợi ý nhập hàng. Phiếu nhập cho phép nhập giá vốn báo giá; khi ghi nhận, giá vốn chính thức của nhà cung cấp và biến thể được cập nhật. Phân quyền: mỗi nhân viên một vai trò cố định, không quyền riêng. Chưa kiểm tra bằng trình duyệt thật trong lần merge này.
