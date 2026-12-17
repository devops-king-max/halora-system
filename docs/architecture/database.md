# Thiết kế database Halora

PostgreSQL 18, một kho, tồn theo biến thể/SKU. Theo yêu cầu trực tiếp ngày 22/10/2026, `database/schema.sql` hiện chứa cả cấu trúc và dữ liệu thực tế đã nhập qua web, dùng để phục hồi vào database trống. Đây là bản chụp dữ liệu hiện tại, không phải bộ seed giả hay mật khẩu mặc định.

## Đồng bộ cấu trúc và dữ liệu từ database đang dùng — 22/10/2026

Đã xuất lại `database/schema.sql` từ database `halora` trên service Docker Compose `db` (PostgreSQL 18.6), là database mà API đang kết nối. Bản build chỉ mở database trong mạng Compose; kết nối host `127.0.0.1:5433` không truy cập được trong lượt này nên không dùng PostgreSQL Windows làm nguồn thay thế.

Bản xuất gồm 45 bảng, 19 view và 74 khóa ngoại, cùng domain, hàm, trigger, chỉ mục, cấu hình hệ thống và dữ liệu thực tế. Sau khi người dùng làm rõ yêu cầu, bản chỉ có cấu trúc ở bước trước đã được thay bằng bản chụp đầy đủ: 340 bản ghi trên 41 bảng được đối chiếu, gồm 3 tài khoản, 3 sản phẩm, 3 SKU, 1 đơn hàng và 10 bản ghi media. Mã, UUID, giá trị tài chính, lịch sử, thông tin đã chốt và giá trị hiện tại của 17 bộ đếm được giữ nguyên. Mật khẩu tài khoản vẫn ở dạng hash như database nguồn, không chuyển thành mật khẩu rõ hoặc mật khẩu mặc định.

Không xuất dữ liệu các bảng phiên đăng nhập, token đặt lại mật khẩu và cache phản hồi idempotency; cấu trúc các bảng này vẫn có đầy đủ. Baseline được ghi thành một dòng `schema.sql` để bộ cài nhận bản import và ghi checksum của chính file này. SQL không chứa tệp ảnh nhị phân: khi phục hồi ở môi trường khác cần sao chép volume uploads tương ứng để các bản ghi media hiển thị đúng ảnh.

Đã import toàn bộ SQL trong transaction vào database tên ngẫu nhiên riêng trên PostgreSQL Docker; đối chiếu cột, ràng buộc, chỉ mục, view, trigger, hàm và toàn bộ từng dòng dữ liệu của 41 bảng với nguồn. Ba bảng tạm nêu trên rỗng đúng chủ đích; baseline có một dòng; bộ cài nhận import trực tiếp và chạy lặp không áp lại schema hoặc nạp lại dữ liệu. Database thử đã được xóa sau kiểm tra. Các kiểm thử chuẩn giả định SQL không có dữ liệu nghiệp vụ không được chạy để đánh giá bản chụp này; phép kiểm tra phục hồi dùng dữ liệu nguồn thực tế.

Lượt này chỉ xuất file, không thay đổi dữ liệu hoặc baseline của database nguồn, không khởi tạo lại và không rebuild/restart container. Checksum của file xuất mới khác baseline đang lưu ở nguồn; vì vậy không chạy lại `db:init` với file mới trên database nguồn đang có dữ liệu. Việc chấp nhận baseline mới cho database đang dùng cần quy trình chuyển đổi được cho phép riêng; không tự sửa marker hoặc áp lại SQL trong bước xuất. Trạng thái thực tế sau kiểm tra: `db`, `api`, `admin`, `storefront`, `mailpit` đang chạy và healthy; `migrate` đã thoát mã 0. Không chạy build/test giao diện vì không sửa mã ứng dụng.

## ERD đầy đủ

File [halora-erd.drawio](halora-erd.drawio) là sơ đồ chỉnh sửa được trong draw.io, gồm toàn bộ 45 bảng, 420 cột và 74 khóa ngoại trên duy nhất tab `Database Halora tổng hợp` (ID `ERD_Tong_hop`). Bản này cập nhật trực tiếp vào [file CNPM trên Drive](https://drive.google.com/file/d/1CTKmdieD_Q1rYLZncGedjayG95QKO-NO/view), giữ nguyên file và tab có sẵn. Mỗi bảng thể hiện tên SQL, nhãn tiếng Việt, kiểu cột, PK/FK/unique một cột và nullability; bảng tra bên dưới ghi đủ cột của 74 FK, kể cả khóa ghép. Tooltip giữ định nghĩa cột và các unique constraint. Không biểu diễn view hay tham chiếu đa hình thành bảng/khóa ngoại vật lý.

Kiểm chứng bản draw.io ngày 22/10/2026: đối chiếu danh sách/cột/thứ tự cột và 74 ánh xạ FK với `database/schema.sql` và Mermaid; parse XML xác nhận đúng một tab với ID/tên cũ, 45 bảng, 420 hàng cột và 74 đường quan hệ; kiểm tra không có bảng chồng lên nhau và xem bản render bố cục/cận cảnh. Đã tải lại file sau khi cập nhật Drive, xác nhận nội dung khớp từng byte với bản cục bộ và giữ đúng file ID/tab ID/tên tab. `git diff --check` đạt. Đây là kiểm chứng artifact từ source, chưa mở bằng ứng dụng draw.io. Không khởi tạo hoặc sửa database. Docker daemon không truy cập được qua `dockerDesktopLinuxEngine` khi kiểm tra `docker compose ps --format json`; không xác nhận container đang chạy. Không chạy build/test ứng dụng vì chỉ thay tài liệu/sơ đồ.

File [halora-erd.mmd](halora-erd.mmd) chứa một khối `erDiagram` thuần, có thể sao chép toàn bộ vào Mermaid. Bao gồm 45 bảng, 420 cột và 74 khóa ngoại vật lý, kể cả khóa ghép và bảng hỗ trợ; không đưa 19 view API vào ERD vì chúng là dữ liệu suy ra.

PK/FK thể hiện khóa chính/ngoại; UK chỉ đánh dấu unique một cột. Chú thích UQ(a, b) là một khóa unique ghép, không có nghĩa từng cột đều unique riêng. Các unique index trên biểu thức/điều kiện nằm trong schema.sql. Quan hệ được suy ra từ nullability, PK và unique; sổ promotion_usage còn áp dụng CHECK XOR và UNIQUE NULLS NOT DISTINCT nên mỗi điều kiện có tối đa một dòng lịch sử lần dùng đầu. Liên kết đa hình source_type/source_id không có FK vật lý nên không tự thêm quan hệ giả.

Đã kiểm tra bộ phân tích và render thực tế bằng Mermaid 12.2.0 trên Chrome; mô hình sau parse có đúng 45 entity, 420 thuộc tính và 74 quan hệ. Sơ đồ đầy đủ có kích thước lớn, cần phóng to khi xem. Khối dưới đây là bản quan hệ chính rút gọn.

## Quan hệ chính

```mermaid
erDiagram
  accounts ||--o| customers : "hồ sơ CUSTOMER"
  accounts ||--o| employees : "hồ sơ STAFF"
  accounts ||--o{ account_permission_overrides : "quyền riêng STAFF"
  permissions ||--o{ account_permission_overrides : "cho phép/chặn"
  accounts ||--o{ auth_sessions : "phiên"
  accounts ||--o{ password_reset_tokens : "reset"
  employees ||--o{ employee_roles : "gán"
  roles ||--o{ employee_roles : "vai trò"
  roles ||--o{ role_permissions : "cấp quyền"
  permissions ||--o{ role_permissions : "quyền"
  customers ||--o{ customer_addresses : "địa chỉ"
  customers ||--|| carts : "giỏ"
  carts ||--o{ cart_items : "dòng"
  categories ||--o{ products : "loại sản phẩm"
  brands ||--o{ products : "thương hiệu"
  products ||--o{ product_variants : "SKU"
  products ||--o{ product_images : "ảnh"
  media_assets ||--o{ product_images : "file"
  product_variants ||--|| inventory_balances : "số dư"
  product_variants ||--o{ cart_items : "chọn mua"
  suppliers ||--o{ supplier_variants : "cung ứng"
  product_variants ||--o{ supplier_variants : "mặt hàng"
  suppliers ||--o{ goods_receipts : "nhập"
  goods_receipts ||--|{ goods_receipt_items : "dòng"
  product_variants ||--o{ goods_receipt_items : "nhập SKU"
  inventory_adjustments ||--|{ inventory_adjustment_items : "điều chỉnh"
  product_variants ||--o{ inventory_adjustment_items : "kiểm kê"
  product_variants ||--o{ stock_movements : "bút toán"
  customers ||--o{ orders : "mua"
  orders ||--|{ order_items : "snapshot hàng"
  product_variants ||--o{ order_items : "tham chiếu SKU"
  orders ||--o{ order_discounts : "snapshot ưu đãi"
  orders ||--o{ order_status_history : "lịch sử"
  promotions ||--o{ product_promotion_rules : "ưu đãi dòng"
  promotions ||--o{ order_promotion_rules : "ưu đãi đơn"
  promotions ||--o{ vouchers : "mã giảm"
  vouchers ||--o{ voucher_redemptions : "giữ và dùng"
  orders ||--o{ voucher_redemptions : "lịch sử giữ lượt voucher"
  orders ||--o{ payments : "thu tiền"
  payments ||--o{ refunds : "hoàn tiền"
  orders ||--o| invoices : "hóa đơn"
  invoices ||--|{ invoice_items : "giá gốc snapshot"
  accounts ||--o{ audit_logs : "thao tác"
  accounts ||--o{ idempotency_keys : "kết quả đã commit"
```

Đây là ERD nghiệp vụ; quan hệ bắt buộc và tên cột cụ thể xem [từ điển dữ liệu](data-dictionary.md) được xuất từ schema thực tế.

## Quy ước và ràng buộc

- ID UUID, ngày giờ `timestamptz`; cột SQL `snake_case`, DTO JSON `camelCase`.
- Domain `money_vnd` là `numeric(18,0)` không âm; tiền truyền qua API bằng chuỗi. Domain `discount_percent` là `numeric(5,2)` trong 0–100. Giá trị tính bằng số nguyên BigInt, làm tròn xuống tại từng bước giảm.
- `halora_code` dùng sequence để cấp mã hồ sơ/chứng từ, không dùng số lượng bản ghi để tạo mã. Sequence có thể có khoảng trống sau rollback.
- Các bản ghi chỉnh sửa có `created_at`, `updated_at`, `version`; trigger `halora_touch` tăng version. Ghi sửa phải khóa/kiểm tra version trong transaction.
- Username/email unique trong từng realm, không phân biệt hoa thường. Khóa ngoại ghép account/realm bảo đảm hồ sơ nhân viên/khách đúng nhóm tài khoản.
- Tên loại sản phẩm, thương hiệu và SKU unique sau trim/lower; product slug unique.
- Một giỏ/khách, một dòng/SKU trong giỏ/đơn, tối đa một hóa đơn/đơn. Partial unique index bảo đảm tối đa một địa chỉ mặc định/khách.
- Khóa ngoại ghép `(product_id, variant_id)` bảo đảm ảnh/dòng hàng thuộc đúng sản phẩm. Phiếu nhập còn tham chiếu `(supplier_id, variant_id)` để bảo đảm đúng cung ứng.
- Dòng giao dịch, bút toán kho và hồ sơ đã được sử dụng dùng FK hạn chế xóa. Chỉ dữ liệu phụ thuộc tạm thời như dòng giỏ, token phiên mới được xóa theo chủ thể.
- `inventory_balances.stock_quantity >= 0`; `stock_movements` lưu `quantity_delta`, trước/sau và nguồn. Unique theo biến thể/loại nguồn/ID nguồn chống xuất/nhập cùng nguồn lặp.
- Ràng buộc check kiểm tra giá trị của bản ghi; tổng chứng từ, trạng thái hợp lệ và điều kiện liên bảng do service kiểm tra cùng transaction. Không dùng CHECK liên bảng.

## Nhóm dữ liệu

| Nhóm | Trách nhiệm |
|---|---|
| accounts, employees, customers | Tài khoản, hai realm và hồ sơ; khóa tài khoản thu hồi phiên |
| roles, permissions, employee_roles, role_permissions | Quyền chi tiết; vai trò mặc định ADMIN, SALES, WAREHOUSE, ACCOUNTANT, CUSTOMER |
| auth_sessions, password_reset_tokens | Chỉ lưu hash refresh/reset token; xoay vòng, thu hồi và token reset dùng một lần |
| customer_addresses, carts, cart_items | Địa chỉ hiện tại, giỏ riêng khách; chưa giữ kho |
| categories, brands, products, product_variants | Loại sản phẩm, thương hiệu, mô tả và SKU/giá hiện hành |
| media_assets, product_images | File thật và thứ tự ảnh; ảnh public không chứa credential |
| suppliers, supplier_variants | Nhà cung cấp và danh sách SKU được cung ứng |
| promotions, product_promotion_rules, order_promotion_rules, vouchers | Mỗi chương trình có một type PRODUCT/ORDER/VOUCHER; khóa ngoại ghép chặn điều kiện sai loại; đơn vẫn kết hợp chương trình khác nhau |
| promotion_usage | Sổ từng áp dụng điều kiện; trigger từ order_discounts, không mất dấu khi sửa đơn chờ; FK ngăn xóa cấu hình đã dùng |
| orders, order_items, order_discounts, order_status_history | Snapshot giao dịch và lịch sử trạng thái; sửa hồ sơ không đổi giao dịch cũ |
| voucher_redemptions | HELD khi đặt, USED khi xác nhận, RELEASED khi hủy hợp lệ; giữ lượt có khóa đồng thời |
| payments, refunds | Đối soát thu/hoàn thủ công, số tiền đã xác nhận, mã tham chiếu unique |
| invoices, invoice_items | Hóa đơn từ đơn hoàn tất, tổng dòng theo giá gốc; không tác động kho |
| goods_receipts, goods_receipt_items | Phiếu nhập DRAFT → POSTED; POSTED mới tăng kho |
| inventory_adjustments, inventory_adjustment_items | Điều chỉnh có lý do, delta và người thực hiện; POSTED khóa nội dung |
| inventory_balances, stock_movements | Số dư và sổ kho; cập nhật trong cùng transaction, không ghi lùi thời điểm |
| audit_logs, idempotency_keys | Truy vết thao tác; lưu kết quả giao dịch để retry cùng khóa không làm lại |

Các view `api_*` tổng hợp cấu trúc trả cho API, loại bỏ hash/token và giữ tiền dạng chuỗi. Báo cáo dựa trên bảng gốc để kiểm soát thời điểm ghi nhận và tránh nhân đôi tổng khi join dòng hàng.

Form biến thể quản trị chuẩn hóa `color`, `volumeMl`, `weightGrams`, `referenceCostPrice` bị bỏ trống thành `null` khi tạo/sửa, đúng các trường nullable nhưng bắt buộc hiện diện trong `VariantInput`. SKU trống được bỏ khỏi request để backend cấp mã; tiền giữ dạng chuỗi số nguyên VND, giá vốn `0` khác `null`. Không thay hợp đồng OpenAPI, cấu trúc database hoặc quy trình cập nhật tồn kho.

Quy tắc này cũng áp dụng cho mô tả loại sản phẩm/thương hiệu và mô tả/thành phần/công dụng sản phẩm: form gửi rõ `null`, tránh mất trường nullable bắt buộc khi JSON bỏ qua `undefined`. `frontend/admin/src/utils/form.ts` dùng chung việc chuẩn hóa văn bản trống, kiểm tra tiền VND và ánh xạ lỗi API vào trường form, bao gồm tên trường mảng. Trường tùy chọn không nullable như ghi chú phiếu nhập/thanh toán được bỏ khỏi request khi trống; ghi chú hóa đơn khi sửa dùng chuỗi rỗng theo hợp đồng hiện tại. Chi tiết toàn bộ form: [admin-form-validation.md](../handoff/admin-form-validation.md).

## Migration và vận hành

Cài vào database trống bằng `pnpm db:init` hoặc import trực tiếp file SQL duy nhất. `pgmigrations` giữ một baseline schema.sql và SHA-256, chạy lại cùng nguồn không áp lại DDL. Bản SQL hiện tại phục hồi cả dữ liệu thực tế và tài khoản đã có theo yêu cầu ngày 22/10/2026; không chạy bootstrap để ghi đè tài khoản đã phục hồi. Lệnh `pnpm db:export-schema` thông thường vẫn chỉ xuất cấu trúc/cấu hình, nên sẽ thay thế bản dữ liệu này nếu được chạy lại.

Database đang dùng không được tự áp lại schema hoặc reset khi nguồn thay đổi; bộ khởi tạo dừng và yêu cầu quy trình chuyển đổi riêng. `db:verify-schema` tạo hai database thử riêng, đối chiếu bảng/view/sequence/ràng buộc và kiểm tra không áp lại schema sau import. Chi tiết chạy, backup và restore có trong README.

Migration 008 tách cấu hình nhiều loại cũ thành chương trình riêng mà không sửa orders, order_items, order_discounts, voucher_redemptions hay promotion_usage. Điều kiện/voucher giữ UUID và lượt dùng; các tham chiếu trên đơn cũ vẫn trỏ về chương trình lịch sử. View `api_promotions` tính `has_usage` theo cả ledger gốc và cha hiện tại của điều kiện, đồng thời trả `type` và `has_conditions`. Bản xuất schema hiện gồm đủ 8 migration.


### Migration 010 — khuyến mãi trong quy trình mua hàng

- `promotions.max_uses`: tổng đơn chưa hủy tối đa; null không giới hạn, 0 không cho lượt mới.
- `product_promotion_rules`, `order_promotion_rules`, `vouchers`: thêm `discount_type` (PERCENT/FIXED), `discount_amount` numeric(18,0) không âm. CHECK yêu cầu FIXED có số tiền/phần trăm 0, PERCENT không có số tiền cố định.
- Cập nhật bốn view API để trả cấu hình mới, `api_promotions.committed_uses` và index `(promotion_id,order_id)` trên `order_discounts`.
- Giữ nguyên bảng snapshot đơn, lượt voucher và sổ từng sử dụng. Không tạo bảng nghiệp vụ mới, không xóa/sửa snapshot cũ. Schema chuẩn phải được xuất từ database sạch đã migrate đủ 010.


## Gộp SQL và dọn Docker — 18/10/2026

Theo yêu cầu trực tiếp, đã gộp cấu trúc hiện có vào duy nhất database/schema.sql, bỏ SQL migration/seed và công cụ seed. Các mô tả migration ở trên là lịch sử thiết kế, không còn là quy trình cài đặt hiện tại. Chỉ giữ dữ liệu hệ thống roles/permissions/role_permissions và các counter bằng 0. Khởi tạo dùng transaction, khóa advisory và kiểm tra SHA-256; không có reset tự động.

## Quyền riêng tài khoản — 05/11/2026

Bảng `account_permission_overrides` bổ sung vào `schema.sql`: PK `(account_id, permission_id)`, `effect` ALLOW/DENY, `account_realm` cố định STAFF và FK `(account_id, account_realm)` tới accounts bảo vệ CUSTOMER ngay tại PostgreSQL. FK permission dùng RESTRICT; xóa tài khoản xóa override tương ứng. Không lưu bản ghi Kế thừa; không sửa bộ quyền vai trò. Chuyển đổi additive riêng có checksum baseline, không đổi dữ liệu snapshot/counters trong SQL. Xem [hướng dẫn](../handoff/account-access.md).
