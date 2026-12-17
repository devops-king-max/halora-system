# Use case Halora

Cập nhật 22/10/2026 từ mã nguồn hiện tại. [File draw.io](halora-models.drawio) lưu nguyên tab database được tải từ Drive và thêm duy nhất tab `Use case Halora` (ID `UseCase_Halora_20261022`). Bản đã cập nhật trực tiếp trong [file CNPM trên Drive](https://drive.google.com/file/d/1CTKmdieD_Q1rYLZncGedjayG95QKO-NO/view).

## Cách đọc

Một tab gồm 12 khung theo 12 nhóm chức năng, với 82 use case/tác vụ, 148 liên kết tác nhân, 8 quan hệ include, 5 quan hệ extend và 4 quan hệ chuyên biệt hóa tác nhân. Mỗi khung là góc nhìn chức năng của cùng hệ thống Halora. Tác nhân được lặp lại giữa các khung để tránh đường nối đi qua toàn sơ đồ. Tất cả hình và đường nối là đối tượng draw.io chỉnh sửa được.

- V: khách truy cập; C: khách hàng; NV: nhân viên; SMTP: dịch vụ email bên ngoài.
- A: ADMIN (quản trị viên); S: SALES (bán hàng); K: WAREHOUSE (kho); T: ACCOUNTANT (kế toán). A/S/K/T chuyên biệt hóa NV, kế thừa thao tác chung của nhân viên.
- Nét liền không mũi tên: tác nhân tham gia use case. Nét đứt `«include»` đi từ use case chính đến hành vi bắt buộc; `«extend»` đi từ hành vi tùy chọn đến use case được mở rộng. Điều kiện được ghi cạnh quan hệ khi cần.
- Đăng nhập đúng realm, trạng thái hoạt động, quyền và sở hữu là tiền điều kiện chung; không thêm include đăng nhập vào mọi thao tác.
- Khung 01 biểu diễn include gửi email ở luồng khôi phục mật khẩu thành công với email hợp lệ. API trả thông báo chung nếu email không phù hợp; không mặc định gửi email trong nhánh đó.

## Phạm vi được kiểm tra

Quyền được đọc từ các dòng hệ thống roles/permissions/role_permissions trong schema.sql và đối chiếu guard trong backend. Không lấy dữ liệu tài khoản, mật khẩu hoặc bản ghi nghiệp vụ vào sơ đồ. Các điểm cần giữ đúng:

- Chỉ A quản lý cấu hình khuyến mãi; A/S quản lý banner, nhưng S không có media.create.
- A/S/K xác nhận và giao hàng; A/S hoàn tất hoặc hủy đơn; A/T đối soát thu và hoàn tiền.
- A/S/T quản lý hóa đơn theo quyền; S không xóa hóa đơn nháp. Hóa đơn chỉ từ đơn hoàn tất, không tác động kho.
- A/K quản lý phiếu nhập, điều chỉnh, hàng hóa và nhà cung cấp. T chỉ xem phiếu nhập; A/S/K/T xem tồn.
- A/T xem hồ sơ nhân viên; chỉ A sửa. A/T xem và xuất báo cáo.
- Khách chỉ thao tác giỏ, hồ sơ, địa chỉ và đơn của mình. API có sửa đơn chờ chưa thu tiền, nhưng storefront chưa có form sửa; điểm này được ghi chú tại khung 06.
- Không vẽ nhà cung cấp, ngân hàng/cổng thanh toán hoặc hãng giao hàng thành tác nhân có tích hợp trực tiếp. SMTP là hệ thống ngoài có tương tác thực sự.

## Căn cứ source

- [AuthService](../../backend/api/src/modules/auth/auth.service.ts): hai realm, đăng nhập/phiên/mật khẩu, email và guard quản trị.
- [CrudService](../../backend/api/src/core/crud.ts): bộ CRUD chung sinh route `/admin/{path}` từ khai báo tài nguyên của từng module; phần nghiệp vụ riêng gắn qua hook.
- [AccountsService](../../backend/api/src/modules/accounts/accounts.service.ts): tài khoản, tạo tài khoản, vai trò, quyền và phân quyền từng tài khoản. [EmployeesService](../../backend/api/src/modules/employees/employees.service.ts): hồ sơ nhân viên.
- [CatalogService](../../backend/api/src/modules/catalog/catalog.service.ts): loại sản phẩm, thương hiệu, sản phẩm, biến thể, ảnh, banner và các API công khai. [SuppliersService](../../backend/api/src/modules/suppliers/suppliers.service.ts): nhà cung cấp. [PromotionsService](../../backend/api/src/modules/promotions/promotions.service.ts): khuyến mãi, điều kiện, voucher.
- [CustomersService](../../backend/api/src/modules/customers/customers.service.ts): khách hàng, hồ sơ và địa chỉ. [CartService](../../backend/api/src/modules/cart/cart.service.ts): giỏ hàng. [OrdersService](../../backend/api/src/modules/orders/orders.service.ts), [PricingService](../../backend/api/src/modules/orders/pricing.service.ts): sở hữu đơn, báo giá, đơn, thu/hoàn và kho khi chuyển trạng thái.
- [DocumentsService](../../backend/api/src/modules/inventory/documents.service.ts), [StockService](../../backend/api/src/modules/inventory/stock.service.ts): phiếu nhập, điều chỉnh, số dư/bút toán và hóa đơn.
- [ReportsService](../../backend/api/src/modules/reports/reports.service.ts), [FilesService](../../backend/api/src/modules/files/files.service.ts): dashboard, sáu báo cáo, upload, PDF/XLSX.
- [Router quản trị](../../frontend/admin/src/router.tsx), [storefront](../../frontend/storefront/src/main.tsx), [OpenAPI](../api/openapi.yaml): phạm vi giao diện và hợp đồng.

## Kiểm chứng và giới hạn

Đã parse XML, kiểm tra ID duy nhất và liên kết hợp lệ, đối chiếu các liên kết vai trò theo permission, xác nhận các ellipse use case không chồng lên nhau, render bố cục và xem toàn trang cùng cận cảnh. Đã tải lại file sau khi ghi Drive, xác nhận khớp từng byte với bản cục bộ; XML tab database cũ không thay đổi và chỉ tăng đúng một tab. Đây là kiểm chứng artifact native và bản render từ hình học của artifact, chưa mở trực tiếp trong ứng dụng draw.io. Không sửa API/database, không chạy build/test nghiệp vụ, không khởi động/dừng/rebuild Docker; trạng thái Docker chưa kiểm tra lại trong lượt này.

## Chỉ mục use case và quyền

Các mã dưới đây khớp ellipse và tooltip trong tab mới. Quyền ghi tại đây là căn cứ xác định vai trò; thao tác gộp có thể cần quyền create/update/delete tương ứng tại endpoint và bị ràng buộc trạng thái/FK.

### 01 · Tài khoản và phân quyền

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC01.01 | Đăng ký tài khoản khách hàng | V | POST /auth/customer/register |
| UC01.02 | Đăng nhập / đăng xuất CUSTOMER hoặc STAFF | C, NV | POST /auth/{realm}/login; /logout |
| UC01.03 | Cập nhật hồ sơ cá nhân và đổi mật khẩu | C, NV | GET/PATCH /auth/profile; POST /auth/change-password |
| UC01.04 | Yêu cầu liên kết khôi phục mật khẩu | V, C, NV | POST /auth/{realm}/forgot-password |
| UC01.05 | Đặt lại mật khẩu bằng liên kết hợp lệ | V, C, NV | POST /auth/{realm}/reset-password |
| UC01.06 | Gửi email chứa liên kết đặt lại mật khẩu | SMTP | AuthService.forgot: gửi qua SMTP khi email tài khoản hợp lệ |
| UC01.07 | Cấp tài khoản khách hàng | NV | POST /admin/accounts, realm CUSTOMER: nhân viên đang hoạt động; không đòi quyền accounts.create |
| UC01.08 | Cấp tài khoản nhân viên | A | POST /admin/accounts, realm STAFF: guardAdministrator |
| UC01.09 | Tra cứu, khóa / mở tài khoản | A | accounts.read/update và guardAdministrator khi sửa trạng thái |
| UC01.10 | Xem bộ quyền cố định và gán vai trò nhân viên | A | GET /admin/roles, /admin/permissions; PUT /admin/accounts/{id}/roles |

### 02 · Khách hàng

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC02.01 | Tra cứu hồ sơ khách và lịch sử mua hàng | A, S, T | GET /admin/customers; /{id}; /{id}/orders; /{id}/addresses — customers.read |
| UC02.02 | Cập nhật hồ sơ / trạng thái khách hàng | A, S | PATCH /admin/customers/{id} — customers.update |
| UC02.03 | Xóa hồ sơ khách khi không bị tham chiếu | A, S | DELETE /admin/customers/{id}; FK chặn dữ liệu đã dùng — customers.delete |
| UC02.04 | Xem và sửa hồ sơ của mình | C | GET/PATCH /me/profile; PATCH /auth/profile |
| UC02.05 | Thêm, sửa, xóa địa chỉ; chọn địa chỉ mặc định | C | GET/POST /me/addresses; PATCH/DELETE /me/addresses/{id} |

### 03 · Loại sản phẩm

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC03.01 | Xem loại sản phẩm và sản phẩm theo loại | V, C | GET /categories; GET /products?categoryId=... |
| UC03.02 | Tra cứu loại sản phẩm trong quản trị | A, S, K, T | GET /admin/categories — categories.read |
| UC03.03 | Thêm / sửa loại sản phẩm | A, K | POST/PATCH /admin/categories; quyền create/update tương ứng — categories.create |
| UC03.04 | Ngừng hoạt động / xóa loại chưa bị tham chiếu | A, K | PATCH status; DELETE /admin/categories/{id} — categories.delete |

### 04 · Sản phẩm và biến thể

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC04.01 | Tìm kiếm, lọc và xem sản phẩm | V, C | GET /products; /products/{id}; storefront catalog.tsx/search.tsx |
| UC04.02 | Chọn SKU, số lượng; xem giá và ưu đãi | V, C | GET /products/{id}?quantity=N; publicProductPrices |
| UC04.03 | Tra cứu sản phẩm, SKU và thương hiệu | A, S, K, T | GET /admin/products; /variants; /admin/brands — products.read |
| UC04.04 | Quản lý sản phẩm, SKU, giá bán và trạng thái | A, K | CRUD products /variants; không nhận sửa số dư kho — products.create |
| UC04.05 | Quản lý thương hiệu và ảnh đại diện | A, K | CRUD /admin/brands; PUT /admin/brands/{id}/thumbnail — brands.create |
| UC04.06 | Quản lý ảnh sản phẩm và ảnh đại diện | A, K | CRUD /admin/products/{productId}/images; PUT thumbnail — products.update |
| UC04.07 | Tải lên tệp ảnh mới | A, K | POST /admin/media — media.create |
| UC04.08 | Quản lý banner quảng bá trang chủ | A, S | CRUD /admin/banners; SALES có quyền banner, không mặc nhiên có media.create — banners.create |

### 05 · Giỏ hàng

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC05.01 | Xem giỏ hàng của mình | C | GET /me/cart |
| UC05.02 | Thêm SKU vào giỏ | C | POST /me/cart/items |
| UC05.03 | Thay đổi số lượng | C | PATCH /me/cart/items/{id} |
| UC05.04 | Xóa dòng / làm trống giỏ | C | DELETE /me/cart/items/{id}; DELETE /me/cart/items |
| UC05.05 | Chọn mặt hàng và xem báo giá giỏ | C | POST /me/cart/quote; storefront chọn dòng |
| UC05.06 | Áp dụng, đổi hoặc xóa voucher | C | voucherCode trong POST /me/cart/quote |
| UC05.07 | Kiểm tra số lượng có thể mua | Hành vi được include | assertPurchasableStock; stockQuantity - lowStockThreshold |

### 06 · Đơn hàng, giao hàng và thu/hoàn

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC06.01 | Lấy báo giá thanh toán theo địa chỉ / COD / chuyển khoản | C | POST /me/checkout/quote |
| UC06.02 | Đặt đơn hàng | C | POST /me/orders; Idempotency-Key |
| UC06.03 | Xác thực báo giá và tính lại số tiền | Hành vi được include | PricingService.calculate/verify; quoteToken còn hạn và khớp đầu vào |
| UC06.04 | Xem đơn và lịch sử thuộc sở hữu | C | GET /me/orders; /me/orders/{id} |
| UC06.05 | Hủy đơn chờ xác nhận của mình | C | POST /me/orders/{id}/cancel; PENDING_CONFIRMATION |
| UC06.06 | Tra cứu đơn hàng | A, S, K, T | GET /admin/orders; /{id} — orders.read |
| UC06.07 | Xác nhận đơn và xuất kho | A, S, K | POST /admin/orders/{id}/confirm — orders.confirm |
| UC06.08 | Chuyển đơn sang đang giao | A, S, K | POST /admin/orders/{id}/dispatch — orders.dispatch |
| UC06.09 | Hoàn tất đơn đang giao đã thu đủ | A, S | POST /admin/orders/{id}/complete — orders.complete |
| UC06.10 | Hủy đơn chờ / đã xác nhận hợp lệ | A, S | POST /admin/orders/{id}/cancel; hoàn kho nếu đã xuất, tạo nghĩa vụ hoàn nếu đã thu — orders.cancel |
| UC06.11 | Lập khoản thu tiền | A, S, T | POST /admin/orders/{id}/payments — payments.create |
| UC06.12 | Đối soát thu tiền: xác nhận / thất bại | A, T | POST /admin/payments/{id}/confirm hoặc /fail — payments.confirm |
| UC06.13 | Xử lý khoản hoàn tiền: xác nhận / thất bại | A, T | POST /admin/refunds/{id}/confirm hoặc /fail — refunds.confirm |

### 07 · Khuyến mãi và voucher

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC07.01 | Quản lý chương trình và loại khuyến mãi | A | CRUD /admin/promotions; PRODUCT/ORDER/VOUCHER — promotions.create |
| UC07.02 | Quản lý điều kiện ưu đãi sản phẩm | A | CRUD /admin/promotions/{promotionId}/product-rules — promotions.update |
| UC07.03 | Quản lý điều kiện ưu đãi hóa đơn | A | CRUD /admin/promotions/{promotionId}/order-rules — promotions.update |
| UC07.04 | Quản lý mã, điều kiện và giới hạn voucher | A | CRUD vouchers; POST /admin/promotions/voucher-programs; PUT /{id}/voucher-program — promotions.update |
| UC07.05 | Kiểm tra và áp dụng voucher khi mua hàng | C | POST /me/cart/quote; /me/checkout/quote; /me/orders |
| UC07.06 | Tính ưu đãi hợp lệ tốt nhất | Hành vi được include | PricingService: best product rule -> best order rule -> at most one voucher |

### 08 · Hóa đơn

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC08.01 | Tra cứu và xem chi tiết hóa đơn | A, S, T | GET /admin/invoices; /{id} — invoices.read |
| UC08.02 | Lập hóa đơn từ đơn hoàn tất | A, S, T | POST /admin/orders/{id}/invoice; COMPLETED; tối đa một hóa đơn/đơn — invoices.create |
| UC08.03 | Lấy dòng hàng / giá gốc đã chốt từ đơn | Hành vi được include | DocumentsService.invoiceItems; line_subtotal -> line_total |
| UC08.04 | Sửa ghi chú / làm mới dòng hóa đơn nháp | A, S, T | PATCH /admin/invoices/{id}; POST /{id}/refresh-items; không nhập sửa đơn giá thủ công — invoices.update |
| UC08.05 | Xóa hóa đơn đang soạn | A, T | DELETE /admin/invoices/{id}; SALES không có invoices.delete — invoices.delete |
| UC08.06 | Ghi nhận hóa đơn | A, S, T | POST /admin/invoices/{id}/post — invoices.post |
| UC08.07 | Xuất hóa đơn PDF | A, S, T | GET /admin/invoices/{id}/export — invoices.export |

### 09 · Nhân viên

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC09.01 | Tra cứu và xem hồ sơ nhân viên | A, T | GET /admin/employees; /{id} — employees.read |
| UC09.02 | Thêm / sửa hồ sơ nhân viên | A | POST/PATCH /admin/employees; quyền create/update tương ứng — employees.create |
| UC09.03 | Ngừng / mở hoạt động hồ sơ nhân viên | A | PATCH /admin/employees/{id}; thu hồi phiên khi đổi trạng thái — employees.update |
| UC09.04 | Xóa hồ sơ nhân viên chưa bị tham chiếu | A | DELETE /admin/employees/{id}; FK và bảo vệ ADMIN cuối — employees.delete |

### 10 · Nhập hàng và kho

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC10.01 | Tra cứu phiếu nhập | A, K, T | GET /admin/goods-receipts; /{id} — goodsReceipts.read |
| UC10.02 | Soạn, sửa / xóa phiếu nhập nháp | A, K | POST/PATCH/DELETE /admin/goods-receipts; DRAFT — goodsReceipts.create |
| UC10.03 | Ghi nhận phiếu nhập | A, K | POST /admin/goods-receipts/{id}/post — goodsReceipts.post |
| UC10.04 | Xuất phiếu nhập PDF | A, K | GET /admin/goods-receipts/{id}/export — goodsReceipts.export |
| UC10.05 | Xem tồn, cảnh báo và sổ biến động kho | A, S, K, T | GET /admin/inventory/balances; /movements — inventory.read |
| UC10.06 | Tra cứu phiếu điều chỉnh kho | A, K | GET /admin/inventory-adjustments; /{id} — inventoryAdjustments.read |
| UC10.07 | Soạn, sửa / xóa phiếu điều chỉnh có lý do | A, K | POST/PATCH/DELETE /admin/inventory-adjustments; DRAFT — inventoryAdjustments.create |
| UC10.08 | Ghi nhận điều chỉnh kho | A, K | POST /admin/inventory-adjustments/{id}/post — inventoryAdjustments.post |
| UC10.09 | Cập nhật số dư và ghi bút toán kho | Hành vi được include | StockService.apply trong cùng transaction; không để tồn âm |

### 11 · Nhà cung cấp

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC11.01 | Tra cứu nhà cung cấp và danh mục cung ứng | A, K | GET /admin/suppliers; /{supplierId}/variants — suppliers.read |
| UC11.02 | Thêm / sửa hồ sơ nhà cung cấp | A, K | POST/PATCH /admin/suppliers — suppliers.create |
| UC11.03 | Ngừng hợp tác / xóa khi không bị tham chiếu | A, K | PATCH status; DELETE /admin/suppliers/{id} — suppliers.delete |
| UC11.04 | Quản lý SKU cung ứng và trạng thái liên kết | A, K | CRUD /admin/suppliers/{supplierId}/variants — suppliers.update |
| UC11.05 | Cập nhật giá báo cho từng SKU | A, K | quotedCostPrice trên liên kết cung ứng — suppliers.update |

### 12 · Thống kê và báo cáo

| Mã | Use case / tác vụ | Tác nhân trực tiếp | Căn cứ source / quyền |
|---|---|---|---|
| UC12.01 | Xem dashboard tổng quan | A, T | GET /admin/dashboard — reports.read |
| UC12.02 | Xem báo cáo, lọc và so sánh kỳ | A, T | GET /admin/reports/{sales\|payments\|inventory\|purchases\|promotions\|activity} — reports.read |
| UC12.03 | Mở chứng từ nguồn để đối chiếu | A, T | sourceType/sourceId của dòng báo cáo; UI liên kết chứng từ khi có tham chiếu — reports.read |
| UC12.04 | Xuất báo cáo PDF / Excel | A, T | GET /admin/reports/{reportType}/export; tối đa 10.000 dòng — reports.export |
