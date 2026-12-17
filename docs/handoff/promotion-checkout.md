# Hoàn thiện khuyến mãi trong quy trình mua hàng — 18/10/2026

## Kết quả phân tích trước khi sửa

Hệ thống đã có NestJS/pg, bốn bảng cấu hình khuyến mãi, sổ từng sử dụng, snapshot giảm giá trên đơn, tính PRODUCT → ORDER → VOUCHER, kiểm tra quoteToken và khóa lượt voucher. Vì vậy nhận định “chỉ có ba tùy chọn giao diện” không đúng hoàn toàn với source hiện tại.

Các phần thiếu khiến trải nghiệm chưa hoàn chỉnh:

- Cấu hình/API/bộ tính chỉ có phần trăm, chưa có số tiền cố định.
- Chỉ voucher có giới hạn lượt, chương trình PRODUCT/ORDER chưa có giới hạn tổng đơn.
- Catalog/chi tiết/giỏ hiển thị giá gốc; ưu đãi chỉ được tính khi chủ động lấy báo giá checkout.
- Tạo chương trình chỉ lưu metadata, phải chuyển sang chi tiết để thêm điều kiện; không có cấu hình theo loại ngay trong form tạo.
- Nhập voucher chưa có nút áp dụng/xóa riêng; lý do lỗi gộp chung.
- Một số selector browser test còn dùng nhãn của giao diện xác thực cũ; đã cập nhật theo nhãn hiện tại để chạy hồi quy đầy đủ.

## File thay đổi

| Nhóm | File |
|---|---|
| Backend tính chung mới | `backend/api/src/modules/promotions/promotion-pricing.ts` |
| Backend tích hợp | `backend/api/src/modules/orders/pricing.service.ts`, `orders.service.ts`, `backend/api/src/modules/catalog/catalog.service.ts`, `backend/api/src/modules/promotions/promotions.service.ts` |
| Admin | `frontend/admin/src/pages/promotions/PromotionsPage.tsx`, `PromotionConditions.tsx`; `components/common/BusinessCodeSelect.tsx` truyền id để label chọn sản phẩm hoạt động đúng |
| Khách hàng | `frontend/storefront/src/catalog.tsx`, `commerce.tsx`, `ui.tsx`, `styles.css` (ngắt dòng tên dài trên mobile) |
| Hợp đồng/client | `docs/api/openapi.yaml`, `packages/api-client/src/types.ts`, `client.ts` |
| Database | `database/schema.sql` (đã gộp các migration cũ theo yêu cầu ngày 18/10/2026) |
| Kiểm thử | `backend/api/test/promotion-checkout.test.ts` mới; cập nhật `backend/api/test/integration.test.ts` |
| Bàn giao | `README.md`, tài liệu kiến trúc backend/database/data-dictionary, `screen-api-mapping.md`, báo cáo này |

## Database và API

Migration 010 thêm `discount_type`/`discount_amount` vào `product_promotion_rules`, `order_promotion_rules`, `vouchers`; thêm `promotions.max_uses`, index đếm lượt và cập nhật bốn view API. Không tạo bảng nghiệp vụ mới và không sửa migration cũ. Các trường mới có mặc định tương thích; dữ liệu phần trăm hiện hữu giữ nguyên, không viết lại tiền trên đơn cũ.

Tất cả endpoint có prefix `/api/v1`:

| API | Thay đổi |
|---|---|
| CRUD `/admin/promotions` | Nhận maxUses; trả maxUses/committedUses; kiểm tra version và không hạ giới hạn dưới số đơn đang dùng/giữ |
| CRUD `/admin/promotions/{promotionId}/product-rules`, `/order-rules`, `/vouchers` | Nhận/trả discountType, discountAmount; tiếp tục dùng discountPercent, minOrderAmount/minQuantity, maxDiscountAmount và giới hạn voucher |
| GET `/products` | Giá gốc/giảm của biến thể có giá sau ưu đãi thấp nhất |
| GET `/products/{id}?quantity=N` | Giá sau PRODUCT và tổng dòng đúng theo N, tỷ lệ giảm, tên chương trình |
| POST `/me/cart/quote` (mới) | Nhận items/voucherCode; trả items/amounts/discounts từ backend, không cần địa chỉ hoặc giữ lượt |
| POST `/me/checkout/quote`, POST/PATCH `/me/orders` | Dùng bộ tính chung, kiểm tra lại giá/thời gian/lượt trước khi ghi snapshot |
| Xác nhận/hủy/thanh toán hiện có | Giữ nguyên nghiệp vụ kho và đối soát; snapshot và voucher HELD/USED/RELEASED được bảo toàn |

Các API quản lý tiếp tục dùng quyền nhân viên từ migration; CUSTOMER không được tạo/sửa/xóa khuyến mãi. Backend bỏ qua mọi giá/giảm tự tính của frontend vì input chỉ chứa SKU/số lượng, địa chỉ, phương thức, mã voucher và quoteToken. Mã voucher vẫn VC01… theo AGENTS.md, không nhận SALE10 tự do.

## Luồng thực tế

1. Admin chọn loại trong form, nhập điều kiện tương ứng. Frontend tạo DRAFT, lưu điều kiện, rồi mới bật trạng thái yêu cầu. Nếu bước cấu hình/kích hoạt lỗi, giữ bản nháp, báo rõ và mở cửa sổ chỉnh sửa để sửa. Nhiều sản phẩm có thể được thêm bằng nhiều điều kiện ngay trong cửa sổ chỉnh sửa chương trình PRODUCT.
2. PRODUCT: server chọn một ưu đãi có số tiền giảm tốt nhất trên mỗi dòng, xét SKU/sản phẩm, số lượng tối thiểu và trần. Tiền cố định áp dụng một lần/dòng. Giá catalog áp dụng cho một đơn vị; chi tiết tính lại theo số lượng và hiển thị tổng chính xác.
3. ORDER: xét tiền hàng sau giảm sản phẩm, chọn một điều kiện tốt nhất; không giảm phí giao hàng. Đổi giỏ làm mất ngưỡng thì ưu đãi tự biến mất ở báo giá mới.
4. VOUCHER: khách nhấn Áp dụng/Xóa/đổi mã trong giỏ hoặc checkout. Backend kiểm tra tồn tại, trạng thái, hiệu lực chương trình, ngưỡng sau giảm ORDER, giới hạn chương trình/voucher/mỗi khách. Lỗi cụ thể hiển thị ngay; không cho thanh toán bằng báo giá lỗi/cũ.
5. Tạo/sửa đơn tính lại toàn bộ trong transaction và so hash báo giá. Giá/ưu đãi đổi thì yêu cầu xác nhận lại; hết lượt thì từ chối. Đặt đơn giữ lượt, xác nhận dùng lượt, hủy hợp lệ hoàn lượt; chương trình đếm một lượt trên mỗi đơn dù áp dụng nhiều dòng. Báo giá/reload không ghi lượt. Idempotency-Key bảo vệ retry đặt đơn, thu tiền và hoàn tiền.
6. Tiền dùng BigInt/chuỗi nguyên VND; phần trăm tính bằng số nguyên, làm tròn xuống. Tổng giảm không vượt tiền hàng còn lại. Null không giới hạn; trần/lượt bằng 0 giữ nguyên ý nghĩa 0.

Thanh toán hiện tại là COD/chuyển khoản được nhân viên đối soát. Một giao dịch FAILED có thể thử lại nên không tự hủy đơn/hoàn lượt; hủy đơn mới hoàn lượt. Không bổ sung hoặc giả lập cổng thanh toán ngoài.

## Kiểm thử và trạng thái môi trường

Đã chạy thành công `pnpm build`, `pnpm typecheck`, `git diff --check` và `docker compose config --quiet`. Bộ Jest toàn hệ thống với trình duyệt thật và Mailpit thật: **6 suite, 43/43 test passed**, không bỏ qua test. Suite khuyến mãi mới có 10 test gồm unit, API tích hợp và browser tạo đủ ba loại rồi đặt hàng. Browser hồi quy kiểm tra cả mobile 390px; không còn tràn ngang do tên dài. Build Admin còn cảnh báo kích thước bundle lớn (không phải lỗi build). Đã xuất lại schema dưới UTF-8 từ database sạch và chạy thành công `db:verify-schema`: đối chiếu objects, columns, indexes, constraints, views, triggers, functions và replay migration. Lần chạy lại suite khuyến mãi cuối cùng cũng đạt 10/10 test. Mọi dữ liệu kiểm thử nằm trong PostgreSQL 18 tạm với database `halora_test_<UUID>`, bị xóa trong teardown; không nạp dữ liệu kiểm thử vào database bán hàng. Mailpit tạm dùng cổng ngẫu nhiên; các trình duyệt chạy headless với API thật.

Các trường hợp được kiểm tra bởi suite mới và suite hồi quy: ngưỡng hóa đơn đủ/thiếu; giá PRODUCT và minQuantity; chọn ưu đãi tốt nhất; voucher đúng/sai/ngừng/chưa bắt đầu/hết hạn/hết lượt; thay giỏ mất ngưỡng; cộng ba loại; snapshot và tiền database; thanh toán thất bại/hủy; hai khách cạnh tranh lượt cuối voucher và chương trình; hết hạn sau báo giá; reload không nhân đôi; số tiền cố định, trần 0, lượt 0, chặn tổng âm; quyền CUSTOMER; tạo ba loại qua form Admin và mua hàng thực sự qua browser.

## Chạy và nghiệm thu thủ công

Bản Docker cục bộ:

```powershell
pnpm db:backup:docker
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps -a
```

`migrate` kết thúc mã 0 là bình thường. API chạy host dùng `pnpm db:migrate` sau khi thiết lập kết nối đúng. Không reset database, chạy lại seed hoặc xóa volume.

Kiểm tra source:

```powershell
pnpm build
pnpm typecheck
# TEST_DATABASE_URL phải trỏ PostgreSQL 18 riêng cho kiểm thử, có quyền CREATEDB.
$env:HALORA_BROWSER_TEST='true'
pnpm test
pnpm db:verify-schema
```

Có thể đặt SMTP_HOST/SMTP_PORT/MAILPIT_TEST_URL cho Mailpit kiểm thử riêng; bộ test cũng có SMTP capture cục bộ. Không in giá trị kết nối/mật khẩu vào báo cáo. Với máy hiện tại, cấu hình test cũ ở cổng 5433 không kết nối được nên lần xác minh dùng PostgreSQL và Mailpit Docker tạm ở các cổng ngẫu nhiên.

Nghiệm thu thủ công:

1. Admin tạo PRODUCT (20%), chọn sản phẩm giá 300.000đ; ORDER (tiền cố định 50.000đ, ngưỡng 400.000đ); VOUCHER (10%, trần 100.000đ), bật và đặt thời gian bao phủ hiện tại. Dùng sản phẩm/dữ liệu thật có sẵn hoặc dữ liệu nhập riêng theo yêu cầu, không chạy seed tự động.
2. Khách mua hai đơn vị: tiền hàng 600.000đ, giảm PRODUCT 120.000đ, ORDER 50.000đ, voucher 43.000đ, cộng phí giao hàng cấu hình. Nếu phí 30.000đ thì phải trả 417.000đ. Xóa voucher phải còn 460.000đ; đổi còn một đơn vị thì ORDER không đủ ngưỡng.
3. Áp dụng lại voucher, sang checkout và reload. So sáu khoản tiền với đơn sau khi đặt; sửa cấu hình ưu đãi không đổi đơn đã lưu.
4. Đặt giới hạn 1 trên chương trình/voucher mới, dùng hai khách lấy báo giá rồi đặt đồng thời; tối đa một khách nhận lượt. Hủy đơn hợp lệ rồi khách còn lại lấy báo giá/đặt lại; lượt được hoàn đúng một lần.
5. Thử mã sai/hết hạn, trần 0, ngừng chương trình, xóa điều kiện chưa dùng; điều kiện đã dùng phải được bảo vệ. Xác nhận đơn trừ kho, hủy hợp lệ hoàn kho, lập hóa đơn không thay kho.

## Giới hạn

Không có cổng thanh toán ngoài để xác minh số tiền request/callback; đã kiểm tra số tiền đơn và đối soát thủ công theo tích hợp hiện hữu. Kiểm thử không tạo tải hiệu năng lớn. Để bảo vệ lượt hiện tại, pricing tuần tự hóa các chương trình ACTIVE; cần đo contention nếu mở rộng lưu lượng. Số tiền giảm cố định PRODUCT được định nghĩa theo dòng, không theo từng đơn vị. Giá bình quân discountedPrice làm tròn nguyên VND; tổng lineTotal là giá trị chính xác khi số lượng lớn hơn 1.


### Bản Docker cục bộ đã cập nhật

Đã tạo backup trước cập nhật tại `.local/backups/halora-2026-10-18T05-42-54.233Z-839d200d.dump` (file cục bộ bị Git/Docker bỏ qua). `docker compose up --build -d --wait` thành công; migrate chạy đúng một migration mới, tên cuối `010_promotion_checkout`, kết thúc mã 0. API/Admin/storefront/db/Mailpit đều healthy. Kiểm tra HTTP qua cả cổng 8081 và 8082: `/api/v1/ready` trả ready, `/api/v1/products` trả đủ originalPriceFrom/discountedPriceFrom/discountPercent. Không nạp dữ liệu kiểm thử vào database bán hàng.

Mở Admin `http://localhost:8081`, web khách hàng `http://localhost:8082`; dùng Ctrl+F5 để lấy giao diện mới. Không cần chạy lại migration trên máy này. Các máy khác làm theo lệnh cập nhật ở trên. PostgreSQL/Mailpit/volume tạm dành cho kiểm thử đã được dọn.


### Điều chỉnh theo yêu cầu: gộp xem và sửa

Đã gộp nút xem ưu đãi với Chỉnh sửa ngay tại danh sách. Một cửa sổ chứa thông tin chương trình và toàn bộ điều kiện theo loại, hỗ trợ thêm/sửa/xóa ưu đãi tại chỗ. Form sửa điều kiện nằm trực tiếp trong cửa sổ này. Đã bỏ trang chi tiết riêng; link cũ redirect sang `/promotions?edit=<id>` để mở cùng cửa sổ. Không đổi API, schema hoặc migration cho điều chỉnh giao diện này.


### Kiểm chứng gộp xem/chỉnh sửa khuyến mãi

Đã chuyển cấu hình từ PromotionDetailPage sang PromotionConditions trong modal tại danh sách. Nút Chỉnh sửa và mã KM mở cùng cửa sổ; form sửa điều kiện nằm ngay trong cửa sổ này. Đường dẫn cũ redirect sang modal. Browser hồi quy đã sửa và lưu thông tin chương trình cùng ưu đãi cho cả PRODUCT/ORDER/VOUCHER, reload xác nhận dữ liệu còn nguyên và kiểm tra pathname luôn là /promotions. Luồng tạo ba loại và khách mua hàng tiếp tục đạt. Kết quả mới: 6 suite, 43/43 test passed (có trình duyệt thật); build Admin và typecheck workspace đạt. Không bổ sung API/migration cho thay đổi giao diện này.

Đã rebuild và cập nhật riêng service Admin bằng `docker compose up --build -d --no-deps --wait admin`. Admin healthy; HTTP cổng 8081 phục vụ bundle mới `index-YgydCRsG.js` có trình chỉnh sửa gộp và form ưu đãi nội tuyến. API/db/storefront/Mailpit tiếp tục healthy.


## Cập nhật theo yêu cầu xóa dữ liệu và bỏ bảng ưu đãi

Người dùng đã xác nhận xóa cả chương trình và lịch sử khuyến mãi liên quan. Đã backup tại `.local/backups/halora-2026-10-18T06-11-53.431Z-c042c280.dump`, sau đó thực hiện một transaction xóa 4 promotions, 1 product_promotion_rules, 1 order_promotion_rules, 1 vouchers, 3 promotion_usage, 13 order_discounts và 6 voucher_redemptions. Đã bỏ liên kết product_promotion_rule_id trên 2 dòng hàng, giữ nguyên tên/giá/số lượng/số tiền đã chốt. Băm đối chiếu trong transaction xác nhận orders, order_items (ngoài khóa liên kết đã bỏ), payments/refunds, invoices/items, inventory_balances và stock_movements không đổi. Cả cấu hình và lịch sử khuyến mãi còn 0 dòng. Không reset bộ đếm mã hoặc database; có audit cho thao tác PURGE_PROMOTIONS. Đây là thao tác riêng theo yêu cầu trên database cục bộ, không đưa DELETE vào migration/khởi động và không nạp lại seed.

Giao diện hiện dùng trường giảm giá trực tiếp trong form tạo/sửa và một nút Lưu thay đổi. Đã bỏ toàn bộ khối bảng trong ảnh: tiêu đề riêng, Thêm ưu đãi, tìm kiếm, Làm mới, thông báo lượt, bảng và phân trang. Sản phẩm áp dụng có thể thêm dòng trong form. Các API hiện hữu tiếp tục thực hiện validation/quyền/version; lỗi sau khi một phần đã lưu được báo rõ và nạp lại trạng thái thật.

Kiểm thử sau đổi form trực tiếp: 6 suite, 43/43 test đạt, gồm browser sửa ba loại và đối chiếu dữ liệu sau reload; đã chạy build Admin và typecheck.

Đã cập nhật Docker Admin bằng `docker compose up --build -d --no-deps --wait admin`; tất cả service đang healthy. HTTP cổng 8081 phục vụ bundle `index-Br8oc9mT.js`, không còn chuỗi tìm kiếm/Thêm ưu đãi của bảng cũ, có nút Lưu thay đổi. Đối chiếu database sau triển khai: chương trình/cấu hình/lịch sử khuyến mãi đều 0 dòng.


### Hiển thị sản phẩm áp dụng ngay khi tạo — 18/10/2026

Bộ chọn sản phẩm đã có nhưng nằm dưới metadata, ngoài vùng đầu của modal. Đã chuyển các trường cấu hình theo loại lên ngay sau loại/tên chương trình, trước mô tả, thời gian và giới hạn chung cho cả tạo/sửa; đổi nhãn thành Sản phẩm áp dụng. Nhãn Trạng thái voucher phân biệt với trạng thái chương trình. Chrome kiểm tra vị trí bộ chọn nằm trong vùng nhìn thấy khi nội dung ở đầu, chọn sản phẩm thật qua API, tạo cả ba loại và đặt hàng thành công. 10/10 test của suite promotion-checkout đạt trên PostgreSQL 18 tạm, đã dọn container/volume kiểm thử; build Admin, git diff --check và cấu hình Compose đạt. Build vẫn có cảnh báo bundle lớn hiện hữu.

Đã build image và cập nhật riêng Docker Admin bằng `docker compose build admin` rồi `docker compose up -d --no-deps --wait admin`. Cổng 8081 phục vụ bundle `index-BEv9pOYZ.js` có nhãn mới; `/api/v1/ready` trả 200. Admin/API/db/storefront/Mailpit đều healthy. Không có thay đổi API/schema hoặc thao tác dữ liệu ứng dụng trong lần sửa vị trí trường này.


### Cấu hình số tiền giảm tối đa cho voucher — 18/10/2026

Form tạo/chỉnh sửa voucher hiển thị Số tiền giảm tối đa (VND) cạnh phần trăm/số tiền giảm, có ví dụ giảm 20%, tối đa 100.000đ. Dùng lại maxDiscountAmount đã có trong API/database; không thêm trường trùng hoặc migration. Để trống là không giới hạn, 0 là không giảm. Các loại PRODUCT/ORDER giữ nhãn và vị trí trần hiện hữu.

Đã chạy build Admin, kiểm tra Compose và git diff --check; suite promotion-checkout đạt 10/10, gồm Chrome thật tạo voucher 20% với trần 50.000đ, sửa thành 100.000đ, tải lại xác nhận và báo giá: tiền đủ điều kiện 240.000đ giảm 48.000đ, 670.000đ giảm đúng trần 100.000đ. Luồng giỏ/checkout với hai sản phẩm giảm voucher 86.000đ và lưu đơn tổng 374.000đ. Browser chờ phiên khách hàng được khôi phục trước thao tác mua. Dữ liệu chỉ ở database PostgreSQL 18 tạm; container/volume kiểm thử đã dọn. Ảnh kiểm chứng cục bộ: `.local/promotion-voucher-cap.png`.

Đã build và cập nhật riêng Docker Admin; cổng 8081 phục vụ bundle `index-BuIZPpde.js` có nhãn mới, ready trả 200. Admin/API/db/storefront/Mailpit đều healthy. Không sửa dữ liệu bán hàng trong lần cập nhật giao diện này. Build còn cảnh báo bundle lớn hiện hữu; lần này không chạy lại toàn bộ 6 suite.
