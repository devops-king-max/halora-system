# Halora — Bản đồ Ánh xạ Màn hình và API (Screen to API Mapping)

Tài liệu này đặc tả chi tiết toàn bộ các màn hình trên **Web Quản trị (`frontend/admin`)** và **Web Khách hàng (`frontend/storefront`)**, phương thức HTTP, endpoint API, dữ liệu gửi đi, dữ liệu phản hồi và hành vi giao diện tương ứng theo hợp đồng OpenAPI tại `docs/api/openapi.yaml`.

Phần bổ sung mobile hiện tại: banner đầu Home trong `halora-mobile/src/presentation/components/home-banners.tsx` gọi `services.catalog.banners()` → CatalogRepository → `client.banners.listPublic()` → `GET /api/v1/banners` (public, không cần đăng nhập). Response `{ data: PublicBanner[] }` cung cấp `imageUrl`, `title`, `subtitle`, ID và thứ tự API. Ảnh media nội bộ được phân giải qua origin API hiện tại. Đang tải có spinner, lỗi API/ảnh có thông báo và thử lại, thành công rỗng thì ẩn khối. Có trước/sau khi nhiều banner; refetch khi Home được focus. Không đổi hợp đồng API hoặc dữ liệu banner; `linkUrl` chưa được gắn điều hướng native trong phạm vi này.

---

Quy tắc tồn có thể bán: `availableQuantity = max(0, stockQuantity - lowStockThreshold)` theo SKU. GET /products/:id (variants) và GET /me/cart (items) trả trường mới; stockQuantity vẫn là tồn thực tế. Web khách hàng hiển thị/giới hạn mua theo availableQuantity, báo hết hàng khi bằng 0, chặn giỏ/báo giá/thanh toán vượt mức. Nút giảm số lượng trong giỏ đưa lượng đang vượt mức về giới hạn hiện tại. POST/PATCH giỏ, POST báo giá giỏ/thanh toán, POST/PATCH đơn khách và xác nhận đơn quản trị kiểm tra tại server; quá mức trả 409 INSUFFICIENT_STOCK kèm thông báo lượng tối đa. Cộng thêm giỏ kiểm tra lượng cộng dồn. Đơn chờ không giữ kho, xác nhận kiểm tra lại trước xuất kho. Ví dụ tồn 50/ngưỡng 10: 40 hợp lệ, 41–50 bị từ chối; quản trị vẫn thấy tồn 50.

## 1. Web Quản trị (`frontend/admin`)

Tìm kiếm nâng cao đã chuyển sang `/products` của web khách hàng và Home mobile: chọn nhiều loại sản phẩm/thương hiệu, khoảng giá sau ưu đãi, chỉ còn hàng, nổi bật và loại trừ. GET /api/v1/products thêm filterVariants (giá sau ưu đãi/còn mua được theo từng SKU ACTIVE); không thêm query advancedFilter công khai. Hai client dùng CustomerProductFilters trong API client 1.0.3 để lọc snapshot trước phân trang, giá và còn hàng phải khớp cùng SKU. Admin đã gỡ giao diện và tham số advancedFilter trên toàn bộ 15 danh sách, giữ tìm nhanh/lọc thường; API quản trị cũ tiếp tục tương thích. URL web giữ lọc qua tải lại/Back/Forward, app giữ state Home. Chi tiết: [advanced-search.md](advanced-search.md).

Các bảng danh sách gửi `sortOrder=asc`: tài khoản, khách hàng, nhân viên, loại sản phẩm, thương hiệu, sản phẩm, nhà cung cấp, khuyến mãi và banner dùng `sortBy=code`; đơn hàng (kể cả trong chi tiết khách hàng) dùng `orderCode`; hóa đơn dùng `invoiceCode`; phiếu nhập dùng `receiptCode`; phiếu điều chỉnh dùng `adjustmentCode`; tồn kho, biến thể sản phẩm và biến thể cung ứng dùng `sku`. API so sánh tiền tố/phần số trước phân trang, bảo đảm mã 99 đứng trước 100 và khóa phụ UUID ổn định. `ListQuery` trong API client hỗ trợ toàn bộ các request này. Lịch sử biến động kho và các báo cáo giữ cách sắp xếp theo nghiệp vụ hiện hành.

Trường tùy chọn: các trường nullable bắt buộc hiện diện trong request được gửi rõ `null` khi bỏ trống (mô tả loại sản phẩm/thương hiệu; mô tả/thành phần/công dụng sản phẩm; quy cách/giá vốn biến thể). Trường không nullable nhưng tùy chọn như ghi chú phiếu nhập, mã đối soát và ghi chú thanh toán được bỏ khỏi request khi trống. Form sửa gửi giá trị trống tương ứng để xóa thông tin; giữ phân biệt `0`, `false` và `null`. Đối chiếu tất cả form và các ngoại lệ: [admin-form-validation.md](admin-form-validation.md).

Ảnh đại diện trên bảng Sản phẩm/Thương hiệu: `POST /api/v1/admin/media` (multipart `file`) trả MediaAsset; lưu bằng `PUT /api/v1/admin/products/:id/thumbnail` hoặc `PUT /api/v1/admin/brands/:id/thumbnail` với `{ mediaId, version }`. Response là Product/Brand, gồm `thumbnailMediaId`, `thumbnailUrl`; version thuộc bản ghi đích. Form tạo/sửa gửi `thumbnailMediaId` tùy chọn trong input hiện có. Không gửi URL tự nhập. Cột ảnh có preview và nút tải/thay; lưu thành công mới cập nhật danh sách, lỗi 409 yêu cầu đóng/mở để lấy version mới. Upload/lưu lỗi giữ thông báo và không báo thành công giả.

Tất cả các endpoint quản trị đều có tiền tố `/api/v1/admin` (trừ xác thực tại `/api/v1/auth/staff/*`). Refresh token quản trị được lưu trữ trong HttpOnly Cookie; Access token được lưu trong bộ nhớ (in-memory).

### 1.1. Xác thực & Hồ sơ cá nhân

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Đăng nhập** (`/login`) | Nhập tài khoản/email và mật khẩu, nhấn "Đăng nhập" | `POST /api/v1/auth/staff/login` | `{ identifier, password }` | `{ accessToken, expiresIn, principal }` | Loading spinner trên nút; báo lỗi nếu 401; chuyển hướng vào `/dashboard` khi thành công. Không có mock đăng nhập. |
| **Quên mật khẩu** (`/forgot-password`) | Nhập email nhận hướng dẫn đặt lại | `POST /api/v1/auth/staff/forgot-password` | `{ email }` | `{ message }` | Hiển thị thông báo kiểm tra email khi thành công; không tiết lộ email có tồn tại trong hệ thống. |
| **Đặt lại mật khẩu** (`/reset-password`) | Nhập mã token từ email và mật khẩu mới | `POST /api/v1/auth/staff/reset-password` | `{ token, newPassword }` | `{ message }` | Chuyển về màn đăng nhập khi thành công; báo lỗi nếu token hết hạn. |
| **Hồ sơ cá nhân** (`/profile`) | Tải hồ sơ của chính mình, gồm cả admin | `GET /api/v1/auth/profile` | Header `Authorization: Bearer <token>` | `{ data: AccountProfile }` gồm accountId, realm, username, fullName, email, phone, version | Form dữ liệu thật; không hiển thị danh sách mã quyền. |
| **Sửa thông tin cá nhân** (`/profile`) | Lưu họ tên, email, điện thoại | `PATCH /api/v1/auth/profile` | `{ fullName, email, phone, version }` | `{ data: AccountProfile }` | Cập nhật tên trên thanh đầu trang; lỗi version/trùng email cho phép tải lại. Không cần quyền quản lý nhân sự. |
| **Đổi mật khẩu** (`/profile`) | Nhập mật khẩu hiện tại và mật khẩu mới | `POST /api/v1/auth/change-password` | `{ currentPassword, newPassword }` | `{ message }` | Thành công thì yêu cầu đăng nhập lại; báo lỗi nếu sai mật khẩu cũ. |
| **Đăng xuất** (Header) | Nhấn "Đăng xuất" | `POST /api/v1/auth/staff/logout` | `credentials: "include"` | `{ message }` | Xóa token trong bộ nhớ, xóa cookie, chuyển về `/login`. |

---

### 1.2. Tổng quan Dashboard (`/dashboard`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Bảng điều khiển** (`/`) | Tải dữ liệu tổng quan kinh doanh | `GET /api/v1/admin/dashboard` | Tham số thời gian ISO `from, to` | `DashboardData`: metrics, series, columns, rows, meta | DashboardService độc lập, giữ hành vi hiện tại. Có tải/lỗi/thử lại; không thay dữ liệu chưa tải bằng 0. Không gọi báo cáo tồn đã gỡ. |

---

### 1.3. Loại sản phẩm (`/categories`)

*Thuật ngữ quy ước tiếng Việt: "Loại sản phẩm". Tên kỹ thuật API: `categories`.*

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách loại SP** (`/categories`) | Xem danh sách, phân trang, tìm kiếm | `GET /api/v1/admin/categories` | Params: `page, limit, search, status` | `{ data: Category[], meta: PaginationMeta }` | Table Ant Design; hiển thị empty khi `data.length === 0`; hiển thị error và nút thử lại khi mất kết nối. |
| **Thêm loại SP** (`/categories`) | Mở modal, nhập tên, mô tả, trạng thái | `POST /api/v1/admin/categories` | `{ name, description, status }` | `{ data: Category }` | Validate form bằng Zod; đóng modal và refetch bảng khi thành công. |
| **Sửa loại SP** (`/categories`) | Mở modal sửa, lưu thay đổi | `PATCH /api/v1/admin/categories/:id` | `{ name, description, status, version }` | `{ data: Category }` | Optimistic locking qua trường `version`; báo lỗi nếu xung đột phiên bản (409 Conflict). |
| **Xóa loại SP** (`/categories`) | Nhấn xóa trên dòng bảng | `DELETE /api/v1/admin/categories/:id` | Không có body | `204 No Content` | Popconfirm xác nhận; refetch danh sách sau khi xóa thành công. |

---

### 1.4. Thương hiệu (`/brands`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách thương hiệu** (`/brands`) | Xem danh sách, phân trang, lọc | `GET /api/v1/admin/brands` | Params: `page, limit, search, status` | `{ data: Brand[], meta: PaginationMeta }` | Bảng Ant Design với trạng thái kết nối rõ ràng. |
| **Thêm thương hiệu** (`/brands`) | Nhập form thêm mới | `POST /api/v1/admin/brands` | `{ name, description, status }` | `{ data: Brand }` | Đóng modal, thông báo thành công. |
| **Sửa thương hiệu** (`/brands`) | Chỉnh sửa tên, trạng thái | `PATCH /api/v1/admin/brands/:id` | `{ name, description, status, version }` | `{ data: Brand }` | Quản lý optimistic versioning. |
| **Xóa thương hiệu** (`/brands`) | Xác nhận xóa thương hiệu | `DELETE /api/v1/admin/brands/:id` | Không có body | `204 No Content` | Xóa và cập nhật lại danh sách. |

---

### 1.5. Quản lý Sản phẩm & Biến thể (`/products`, `/products/:id`)

Danh sách sản phẩm có cột **Số lượng** và **Đơn giá**. Với các sản phẩm trên trang hiện tại, web dùng API client gọi `GET /admin/products/:id/variants` và tải đủ các trang SKU (`limit=100` mỗi trang). Số lượng là tổng `stockQuantity` thực tế của tất cả SKU, kể cả ngừng hoạt động; đơn giá lấy `salePrice`, hiển thị một giá nếu giống nhau hoặc khoảng thấp nhất–cao nhất nếu khác nhau, định dạng VND bằng BigInt. Đây là giá bán cấu hình, không phải giá sau khuyến mãi. Khi API thành công mà chưa có SKU, hiển thị “Chưa có SKU”; khi chờ/lỗi hiển thị trạng thái và thử lại, không thay bằng 0. Nút Làm mới tải lại danh sách và các dữ liệu tổng hợp; thay đổi SKU tại trang chi tiết làm mất hiệu lực cache tổng hợp tương ứng. Không thay hợp đồng API hoặc cấu trúc database.

`BusinessCodeSelect` ở chế độ biến thể dùng nhãn `SKU · tên biến thể`, tooltip chứa đủ SKU/biến thể/sản phẩm. Dropdown ghi tên sản phẩm riêng bên dưới, không cắt tên biến thể và tìm theo cả ba thông tin qua `GET /admin/inventory/balances`. Phiếu nhập ghi rõ cột Biến thể / SKU, Số lượng nhập và Giá vốn báo giá (VND) chỉ đọc; nhập nhiều biến thể của cùng sản phẩm bằng nhiều dòng có `variantId` riêng. Không dùng productId làm dòng nhập kho. Dòng request phiếu nhập chỉ gửi variantId/quantity; đơn giá được API lấy từ liên kết nhà cung cấp–SKU.

Form tạo mặc định **Không có biến thể**, hiển thị giá bán bắt buộc, giá vốn tham khảo tùy chọn và ngưỡng cảnh báo. Gửi `ProductCreateInput` với `initialVariant: { salePrice, referenceCostPrice, lowStockThreshold }`; API tạo sản phẩm + một SKU tên/trạng thái theo sản phẩm + số dư 0 trong cùng transaction. Chọn **Có nhiều biến thể** sẽ bỏ `initialVariant` và nhập giá từng biến thể ở trang chi tiết sau. Form sửa thông tin sản phẩm không gửi trường này. Trang chi tiết khi danh sách SKU tải thành công và tổng bằng 0 có **Thiết lập giá bán**; tổng bằng 1 có **Chỉnh sửa giá bán**. Hai thao tác dùng POST/PATCH biến thể, form ẩn tên/quy cách, giữ tên/quy cách của SKU đã có và version khi sửa. Không chỉnh tồn kho. Lỗi tải SKU có thông báo và thử lại, không coi là sản phẩm chưa có giá.

Form tạo/sửa biến thể cho phép bỏ trống màu sắc, dung tích, khối lượng và giá vốn tham khảo; gửi các trường này bằng `null`. SKU trống được bỏ khỏi request để cấp tự động. Tiền nhập bằng chữ số liền (ví dụ `287100`); lỗi định dạng và `fieldErrors` từ API hiển thị tại ô nhập. Giá vốn `0` được giữ nguyên, không chuyển thành `null`.

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách sản phẩm** (`/products`) | Xem danh sách, số lượng, đơn giá; lọc theo loại SP, thương hiệu, trạng thái | `GET /api/v1/admin/products` và `GET /api/v1/admin/products/:id/variants` cho từng sản phẩm trên trang | Danh sách: `page, limit, search, categoryId, brandId, status`; SKU: `page, limit=100` đến hết | `Product[]` và `ProductVariant[]` có phân trang | Tổng tồn thực tế; giá bán hoặc khoảng giá theo SKU; đang tải/lỗi/thử lại riêng; liên kết sang chi tiết. |
| **Tạo mới sản phẩm** (`/products`) | Nhập thông tin SP và giá khi không có biến thể | `POST /api/v1/admin/products` | `ProductCreateInput`: `{ name, slug, categoryId, brandId, description, ingredients, benefits, isFeatured, status, thumbnailMediaId?, initialVariant? }` | `{ data: Product }` | Tạo kèm SKU khi có initialVariant; điều hướng sang `/products/:id` khi toàn bộ giao dịch thành công. |
| **Chi tiết sản phẩm** (`/products/:id`) | Xem toàn diện SP, danh sách SKU/biến thể và thư viện ảnh | `GET /api/v1/admin/products/:id`<br/>`GET /api/v1/admin/products/:id/variants`<br/>`GET /api/v1/admin/products/:id/images` | ID sản phẩm trên URL | Thông tin SP, danh sách biến thể với số lượng tồn kho, giá bán, SKU | Tabs chi tiết; không cho phép chỉnh sửa tồn kho trực tiếp trên form này. |
| **Cập nhật sản phẩm** (`/products/:id`) | Sửa thông tin mô tả, thành phần | `PATCH /api/v1/admin/products/:id` | `{ name, slug, categoryId, brandId, description, ingredients, benefits, isFeatured, status, version }` | `{ data: Product }` | Bảo toàn dữ liệu lịch sử và kiểm tra version. |
| **Thêm biến thể / SKU** (`/products/:id`) | Thêm màu sắc, dung tích, giá bán, ngưỡng cảnh báo tồn | `POST /api/v1/admin/products/:id/variants` | `{ sku, name, color, volumeMl, weightGrams, salePrice, referenceCostPrice, lowStockThreshold, status }` | `{ data: ProductVariant }` | Tồn kho ban đầu = 0; tồn kho chỉ tăng qua Phiếu nhập hàng hoặc Điều chỉnh kho. |
| **Sửa biến thể** (`/products/:id`) | Cập nhật giá bán, tên biến thể | `PATCH /api/v1/admin/products/:id/variants/:variantId` | `{ sku, name, color, volumeMl, weightGrams, salePrice, referenceCostPrice, lowStockThreshold, status, version }` | `{ data: ProductVariant }` | Cập nhật bảng biến thể. |
| **Tải lên hình ảnh** (`/products/:id`) | Upload file ảnh sản phẩm | `POST /api/v1/admin/media` (multipart/form-data) sau đó `POST /api/v1/admin/products/:id/images` | `formData: file` -> `{ mediaId, variantId, altText, sortOrder }` | `{ data: ProductImage }` | Hiển thị thumbnail thực từ URL; nếu chưa có ảnh hiển thị nhãn "Chưa có ảnh". |

---

### 1.6. Khách hàng (`/customers`, `/customers/:id`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách khách hàng** (`/customers`) | Tra cứu theo tên, email, sđt | `GET /api/v1/admin/customers` | Params: `page, limit, search, status` | `{ data: Customer[], meta: PaginationMeta }` | Bảng khách hàng với trạng thái hoạt động. |
| **Chi tiết khách hàng** (`/customers/:id`) | Xem thông tin liên hệ, sổ địa chỉ và lịch sử đơn hàng | `GET /api/v1/admin/customers/:id`<br/>`GET /api/v1/admin/customers/:id/addresses`<br/>`GET /api/v1/admin/customers/:id/orders` | ID khách hàng | Hồ sơ khách hàng, danh sách địa chỉ, bảng đơn hàng | Hiển thị hồ sơ và lịch sử mua sắm từ API. |
| **Khóa / Kích hoạt tài khoản** | Đổi trạng thái tài khoản khách | `PATCH /api/v1/admin/accounts/:accountId` | `{ status: "ACTIVE" \| "LOCKED" \| "INACTIVE", version }` | `{ data: Account }` | Cập nhật ngay trạng thái tài khoản. |

---

### 1.7. Nhân viên, Tài khoản & Phân quyền (`/employees`, `/accounts`, `/roles`)

Vai trò nhân viên dùng `roleIds`, không có trường Vị trí / Chức vụ riêng trên form cấp tài khoản, form hồ sơ, danh sách hoặc chi tiết nhân viên. `position` chỉ còn là dữ liệu legacy, tùy chọn/deprecated trong API tạo/cập nhật hồ sơ và cấp tài khoản; UI không gửi trường này. Phân quyền thực tế do vai trò cùng quyền riêng của tài khoản quyết định; ADMIN luôn toàn quyền.

**Form hiện tại tại `/accounts`:** luôn tạo hồ sơ mới cùng tài khoản. Không có ô **Hồ sơ nhân viên** hay bộ chọn nhân viên đã có hồ sơ, không truy vấn danh sách nhân viên trong modal. Chọn loại tài khoản rồi nhập họ tên, điện thoại, thông tin đăng nhập và vai trò nếu là nhân viên; không nhập vị trí/chức vụ riêng. Form STAFF chỉ gửi nhánh `{ fullName, phone, roleIds? }`; nhánh `employeeId` mô tả bên dưới được giữ ở API để tương thích và không dùng trong form này.

Mọi STAFF hoạt động được vào `/accounts` để cấp CUSTOMER; chỉ ADMIN được cấp STAFF. Người không có `accounts.read` thấy màn hình **Cấp tài khoản khách hàng**, không gọi GET danh sách tài khoản/vai trò/nhân viên; modal khóa loại Khách hàng và không có phần chọn nhân viên/vai trò. `/roles` chỉ dành cho ADMIN. `POST /api/v1/admin/accounts` nhận `CreateAccountInput`, trả `{ data: Account }` (201). Chung: `{ realm, username, email, password }`. CUSTOMER thêm `{ fullName, phone }`, không nhận `employeeId`, `position` hoặc `roleIds`; backend tạo cả hồ sơ và giỏ. STAFF thêm `{ fullName, phone, roleIds? }` để tạo hồ sơ mới, hoặc `{ employeeId, roleIds? }` để cấp cho nhân viên hoạt động chưa có tài khoản; cả hai yêu cầu ADMIN ở backend. Nhánh liên kết hồ sơ có sẵn chỉ giữ ở API để tương thích; server khóa và kiểm tra lại khi lưu, form Tài khoản hiện không dùng nhánh này. `roleIds` được gửi thì đặt các vai trò nhân viên đã chọn; bỏ trường thì giữ vai trò có sẵn hoặc để hồ sơ mới chưa gán vai trò. Form không gửi các trường của chế độ khác. Thành công làm mới các query được phép; lỗi giữ form, hiện thông báo và `fieldErrors`. Quyền xem tài khoản/đổi trạng thái/gán vai trò không được mở thêm. Không ghi mật khẩu ra danh sách hoặc tự gửi email.

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách nhân viên** (`/employees`) | Xem danh sách nhân sự | `GET /api/v1/admin/employees` | Params: `page, limit, search, status` | `{ data: Employee[], meta: PaginationMeta }` | Bảng quản lý nhân sự. |
| **Thêm nhân viên** (`/employees`) | Tạo hồ sơ nhân viên mới | `POST /api/v1/admin/employees` | `{ fullName, phone, email, status }` | `{ data: Employee }` | Chuyển đến hồ sơ để cấp tài khoản; phân quyền tại `/roles`. |
| **Chi tiết nhân viên** (`/employees/:id`) | Xem hồ sơ và tóm tắt vai trò | `GET /api/v1/admin/employees/:id`<br/>`GET /api/v1/admin/roles` | ID nhân viên | Chi tiết nhân viên, vai trò đã gán, danh sách vai trò hệ thống | Nút Quản lý phân quyền mở `/roles?accountId=...` khi đã có tài khoản. |
| **Cấp tài khoản đăng nhập** (`/employees/:id`) | Tạo tài khoản đăng nhập cho nhân viên | `POST /api/v1/admin/employees/:id/account` | `{ username, email, password, roleIds? }` | `{ data: Account }` | Mở Phân quyền cho tài khoản đã tạo. |
| **Endpoint gán vai trò cũ** (không còn form riêng) | Tương thích máy khách cũ | `PUT /api/v1/admin/employees/:id/roles`<br/>`PUT /api/v1/admin/accounts/:id/roles` | `{ roleIds, version }` của entity tương ứng | `{ data: Employee/Account }` | Giữ quyền riêng; cấp ADMIN xóa quyền riêng. Lưu không đổi không thu hồi phiên. |
| **Phân quyền tài khoản** (`/roles?accountId=...`) | Gán vai trò, Kế thừa/Cho phép/Chặn, xem quyền có hiệu lực | `GET /api/v1/admin/accounts?realm=STAFF&roleId=...`<br/>`GET /api/v1/admin/roles`<br/>`GET /api/v1/admin/permissions`<br/>`GET/PUT /api/v1/admin/accounts/:id/access` | PUT `{ roleIds, permissionOverrides: [{ permissionId, effect: ALLOW/DENY }], version }` | `{ data: AccountAccess }` gồm account, employee, roles, permissionOverrides, inheritedPermissionIds, effectivePermissionIds, restrictedPermissionIds, version | Chỉ ADMIN; danh sách và chi tiết, giữ bản soạn khi lỗi, đối chiếu version mới. Khôi phục kế thừa chỉ sửa bản soạn. Đổi thật thu hồi phiên; tự đổi về đăng nhập. |


---

### 1.8. Nhà cung cấp & Nhập hàng (`/suppliers`, `/goods-receipts`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách nhà cung cấp** (`/suppliers`) | Quản lý đối tác cung ứng mỹ phẩm | `GET /api/v1/admin/suppliers` | Params: `page, limit, search, status` | `{ data: Supplier[], meta: PaginationMeta }` | Bảng thông tin liên hệ NCC. |
| **Tạo phiếu nhập hàng** (`/goods-receipts`) | Lập phiếu nhập: chọn NCC, thêm dòng SKU, số lượng và giá vốn báo giá nhập được (tự điền từ báo giá NCC) | `POST /api/v1/admin/goods-receipts` | `{ supplierId, receivedAt, note, items: [{ variantId, quantity, unitCost? }] }` | `{ data: GoodsReceiptDetail }` | Phiếu ở trạng thái `DRAFT` (chưa tăng kho); unitCost do người dùng nhập, mặc định quotedCostPrice của đúng NCC–SKU; khi ghi nhận ghi đè quotedCostPrice và referenceCostPrice, tính tổng và giữ snapshot khi ghi nhận. |
| **Chi tiết phiếu nhập** (`/goods-receipts/:id`) | Xem chi tiết mặt hàng nhập | `GET /api/v1/admin/goods-receipts/:id` | ID phiếu nhập | Chi tiết phiếu nhập và trạng thái | Hiển thị nút "Ghi nhận phiếu nhập" nếu đang ở `DRAFT`. |
| **Ghi nhận phiếu nhập** (`/goods-receipts/:id`) | Xác nhận nhập hàng vào kho | `POST /api/v1/admin/goods-receipts/:id/post` | Header: `Idempotency-Key`<br/>Body: `{ version }` | `{ data: GoodsReceiptDetail }` | **Cộng tồn kho, ghi sổ lịch sử và cập nhật giá vốn trong cùng transaction**: đơn giá đã chốt ghi đè `supplier_variants.quoted_cost_price` của NCC và `product_variants.reference_cost_price` của biến thể (phiếu ghi nhận gần nhất thắng). Gửi lặp cùng Idempotency-Key trả lại kết quả cũ, không cập nhật lần hai. Chuyển trạng thái sang `POSTED`; không thể sửa sau khi đã ghi nhận. |

---

### 1.9. Quản lý Tồn kho & Kiểm kê (`/inventory`, `/inventory-adjustments`)

Phiếu nhập `/goods-receipts` chọn nhà cung cấp trước, chỉ hiện SKU thuộc liên kết cung ứng ACTIVE từ `GET /admin/suppliers/{supplierId}/variants` (API client, tải đủ trang). BusinessCodeSelect ở chế độ supplierId tìm tên/SKU tại client, cache riêng từng nhà cung cấp. Chưa liên kết hiển thị hướng dẫn và link quản lý cung ứng mở tab mới; **Làm mới SKU** tải lại, giữ các ô đã nhập. Đổi nhà cung cấp xóa SKU đã chọn, giữ số lượng; giá báo đổi theo SKU mới. Không biến lỗi tải API thành danh sách rỗng. POST/PATCH phiếu nhập trả 400 với `supplierId` hoặc `items.{index}.variantId` khi nhà cung cấp/SKU/liên kết không hợp lệ; gắn lỗi tại ô và giữ form, không tạo chứng từ/đổi kho khi thất bại. Request dòng hàng chỉ còn variantId/quantity; response vẫn chứa unitCost và thành tiền đã chốt từ báo giá nhà cung cấp.

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách số dư kho** (`/inventory`) | Xem tồn khả dụng, tồn cảnh báo của từng biến thể/SKU | `GET /api/v1/admin/inventory/balances` | Params: `page, limit, search, lowStockOnly` | `{ data: InventoryBalance[], meta: PaginationMeta }` | Bảng số lượng tồn theo SKU; đánh dấu màu đỏ nếu dưới ngưỡng an toàn. |
| **Lịch sử thẻ kho** (`/inventory`) | Tra cứu lịch sử biến động kho | `GET /api/v1/admin/inventory/movements` | Params: `variantId, from, to, type` | `{ data: StockMovement[], meta: PaginationMeta }` | Hiển thị số lượng trước/sau biến động và mã chứng từ tham chiếu. |
| **Tạo phiếu kiểm kê/điều chỉnh** (`/inventory-adjustments`) | Lập phiếu cân đối chênh lệch | `POST /api/v1/admin/inventory-adjustments` | `{ reason, items: [{ variantId, quantityDelta }] }` | `{ data: InventoryAdjustmentDetail }` | Trạng thái ban đầu `DRAFT`. |
| **Ghi nhận điều chỉnh kho** (`/inventory-adjustments/:id`) | Xác nhận cập nhật số dư kho thực tế | `POST /api/v1/admin/inventory-adjustments/:id/post` | Header: `Idempotency-Key`<br/>Body: `{ version }` | `{ data: InventoryAdjustmentDetail }` | Cập nhật số dư kho và tạo bút toán lịch sử thẻ kho. |

---

### 1.10. Khuyến mãi & Voucher (`/promotions`, `/promotions/:id`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách chương trình KM** (`/promotions`) | Quản lý ưu đãi | `GET /api/v1/admin/promotions` | Params: `page, limit, search, type, status, from, to, productId` | `{ data: Promotion[], meta: PaginationMeta }` | Tìm mã/tên; lọc loại PRODUCT/ORDER/VOUCHER, khoảng hiệu lực giao nhau, sản phẩm, trạng thái; phân biệt đã bật và đang trong thời hạn. |
| **Tạo chương trình KM** (`/promotions`) | Tạo ưu đãi mới, chọn đúng một loại | `POST /api/v1/admin/promotions` | `{ name, type, description, startsAt, endsAt, status }` | `{ data: Promotion }`, có `type, hasConditions, hasUsage, version` | Bắt buộc chọn loại; chi tiết chỉ hiện điều kiện tương ứng. PATCH có version; chỉ đổi type khi chưa có điều kiện, chưa từng dùng và chưa ENDED. |
| **Cấu hình giảm giá đơn / SP / Voucher** (`/promotions/:id`) | Thiết lập rule giảm giá và phát hành mã voucher | `POST /api/v1/admin/promotions/:id/product-rules`<br/>`POST /api/v1/admin/promotions/:id/order-rules`<br/>`POST /api/v1/admin/promotions/:id/vouchers` | Chi tiết quy tắc giảm giá (discountPercent, maxDiscountAmount, ngưỡng tối thiểu và giới hạn lượt) | Dữ liệu quy tắc/voucher được lưu | Cập nhật cấu hình ưu đãi. Backend quyết định tính toán giá cuối cùng. |
| **Tra cứu điều kiện** (`/promotions/:id`) | Một phần cấu hình theo type của chương trình | `GET /api/v1/admin/promotions/:id/{product-rules,order-rules,vouchers}` | `page, limit, search` | `{ data, meta }`; có `code, hasUsage, version`; voucher có `usedCount, reservedCount` | Chỉ tải/hiện đúng loại; hiển thị KMSP/KMHD/VC, tìm kiếm và phân trang từ server, lỗi có nút thử lại. Backend chặn ghi sai loại. |
| **Sửa điều kiện** (`/promotions/:id`) | Mở sửa và lưu phần trăm/ngưỡng/trần/giới hạn | `PATCH /api/v1/admin/promotions/:id/{product-rules,order-rules,vouchers}/:conditionId` | Các trường input tương ứng và `version` | Điều kiện sau cập nhật | Đã dùng vẫn sửa mức giảm cho đơn mới, giữ phạm vi sản phẩm/biến thể và mã voucher; ENDED khóa sửa. Trần 0 giảm 0; null không trần. |
| **Xóa điều kiện/chương trình** | Xóa cấu hình chưa từng dùng | `DELETE /api/v1/admin/promotions/:id` hoặc endpoint điều kiện ở trên | Query `version` của bản ghi | `204 No Content` | Ẩn/khóa nút khi `hasUsage`; backend kiểm tra lại. Cấu hình đã dùng chỉ ngừng/kết thúc, không xóa. |

---

### 1.11. Quản lý Đơn hàng (`/orders`, `/orders/:id`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách đơn hàng** (`/orders`) | Tìm kiếm mã đơn, lọc theo trạng thái, ngày đặt | `GET /api/v1/admin/orders` | Params: `page, limit, search, status, from, to` | `{ data: OrderSummary[], meta: PaginationMeta }` | Bảng đơn hàng với nhãn trạng thái và giá trị tiền tệ VND định dạng chuẩn. |
| **Chi tiết đơn hàng** (`/orders/:id`) | Xem toàn bộ snapshot dòng hàng, giá, khuyến mãi, địa chỉ, thanh toán | `GET /api/v1/admin/orders/:id` | ID đơn hàng | `OrderDetail` chứa đầy đủ dòng hàng, khoản giảm giá, thanh toán | Snapshot thương mại khóa sau xác nhận; các nút hành động tương ứng với trạng thái hiện tại. |
| **Xác nhận đơn hàng** (`/orders/:id`) | Nhân viên xác nhận đơn | `POST /api/v1/admin/orders/:id/confirm` | Header: `Idempotency-Key`<br/>Body: `{ version }` | `OrderDetail` | **Xuất kho** cho đơn hàng tại bước này; chuyển sang `CONFIRMED`. |
| **Bắt đầu giao hàng** (`/orders/:id`) | Cập nhật đang giao | `POST /api/v1/admin/orders/:id/dispatch` | `{ version }` | `OrderDetail` | Trạng thái `SHIPPING`. |
| **Hoàn tất giao hàng** (`/orders/:id`) | Xác nhận giao thành công | `POST /api/v1/admin/orders/:id/complete` | `{ version }` | `OrderDetail` | Trạng thái `COMPLETED`. |
| **Hủy đơn hàng** (`/orders/:id`) | Hủy đơn kèm lý do | `POST /api/v1/admin/orders/:id/cancel` | `{ version, reason }` | `OrderDetail` | **Hoàn kho đúng 1 lần duy nhất** nếu đơn đã được xác nhận trước đó. |
| **Xác nhận thanh toán** (`/orders/:id`) | Đối soát chuyển khoản hoặc thu tiền COD | `POST /api/v1/admin/payments/:paymentId/confirm` | Header: `Idempotency-Key`<br/>Body: `{ reference, note }` | `Payment` | Chống ghi nhận trùng lặp qua Idempotency-Key. |
| **Lập hóa đơn từ đơn hàng** (`/orders/:id`) | Tạo hóa đơn bán lẻ | `POST /api/v1/admin/orders/:id/invoice` | Header: `Idempotency-Key`<br/>Body: `{ note }` | `InvoiceDetail` | **Không tác động kho**. Tổng hóa đơn là tổng dòng hàng theo đơn giá gốc chốt trên đơn. |

---

### 1.12. Hóa đơn & Báo cáo (`/invoices`, `/reports`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách hóa đơn** (`/invoices`) | Quản lý hóa đơn lập từ đơn hàng | `GET /api/v1/admin/invoices` | Params: `page, limit, status, from, to, sortBy=invoiceCode, sortOrder=asc` | `{ data: Invoice[], meta: PaginationMeta }` | Main–sub form: bấm bất kỳ vị trí nào trên dòng bên trái hiện chi tiết bên phải và đánh dấu dòng; hỗ trợ Enter/Space. Ba cột gom mã hóa đơn/mã đơn, tiền hàng/trạng thái, người lập/ngày phát hành; không cần cuộn ngang. Đổi lọc/trang bỏ lựa chọn; lọc đưa về trang đầu. |
| **Chi tiết hóa đơn** (khung bên phải tại `/invoices`, đường dẫn trực tiếp `/invoices/:id`) | Xem phiếu bán hàng và xuất PDF | `GET /api/v1/admin/invoices/:id` | ID hóa đơn đang chọn | `InvoiceDetail` | Bố cục phiếu: mã/trạng thái, ngày lập/phát hành, mã đơn, nhân viên, danh sách mặt hàng theo snapshot, số lượng × đơn giá gốc, thành tiền và tổng tiền hàng. Có tải/lỗi/thử lại; khung sticky, cuộn dọc riêng. Nội dung hẹp ≤760px chuyển sang chi tiết có nút quay lại, giữ lọc/trang. Dùng chung nội dung và thao tác theo quyền với trang trực tiếp; mutation làm mới cả danh sách/chi tiết, xóa nháp bỏ lựa chọn. |
| **Ma trận tổng hợp** (`/reports`, tab Tổng hợp) | Chọn khoảng ngày/tháng/quý/năm | `GET /api/v1/admin/reports/summary` | `grain`; RANGE: `from, to` dạng YYYY-MM-DD gồm cả hai ngày; MONTH/QUARTER: `year`; YEAR: `fromYear, toYear` | `ReportMatrix` | Ba dòng thu/chi/lợi nhuận, cột các kỳ và tổng cộng; chỉ POSTED, issuedAt/postedAt; lợi nhuận có thể âm. |
| **Ma trận nhân viên/khách hàng/sản phẩm** (`/reports`) | Chọn nguồn và kỳ, chuyển trang | `GET /api/v1/admin/reports/employees`<br/>`GET /api/v1/admin/reports/customers`<br/>`GET /api/v1/admin/reports/products` | Nhân viên/khách hàng: YEAR; sản phẩm: QUARTER/YEAR. Nhân viên/sản phẩm có `source=INVOICE|GOODS_RECEIPT`. `page, limit` mặc định 1/20 | `ReportMatrix`: periods, rows, totals toàn bộ, meta, generatedAt | Khách hàng chỉ hóa đơn; sản phẩm có số lượng/tiền mỗi kỳ. Dòng có phát sinh, tên snapshot, mã nghiệp vụ, tổng không đổi theo trang. Các kỳ trống là 0 sau khi API thành công. |
| **Xuất ma trận Excel/PDF** | Xuất toàn bộ kết quả đang lọc | `GET /api/v1/admin/reports/:reportType/export` | reportType chỉ summary/employees/customers/products; ReportQuery + `format=xlsx|pdf` | File download, tối đa 10.000 dòng | Cùng phép tính backend; Excel có metadata/tổng; PDF A4 ngang chia kỳ, lặp tiêu đề. Cần reports.export. |
| **Đọc Excel** | Mở file báo cáo Halora để xem lại | `POST /api/v1/admin/reports/excel/read` | Multipart `file`, .xlsx, tối đa 10 MB | `ReportMatrix` đầy đủ sau validation | Cần reports.read. Chế độ Báo cáo từ Excel, phân trang trong RAM, quay lại dữ liệu hệ thống; không ghi chứng từ/kho/cache idempotency, không thực thi công thức. Trong chế độ file, xuất báo cáo hệ thống bị vô hiệu để tránh nhầm nguồn. |

Sáu loại báo cáo cũ và ReportFilterQuery/ReportData đã được thay thế hoàn toàn; dashboard chuyển sang DashboardData riêng. Chi tiết ngữ nghĩa, mẫu file và kiểm chứng: [report-matrices.md](report-matrices.md).

---

### 1.13. Quản lý Banner & Quảng bá (`/banners`)

| Màn hình | Thao tác người dùng | Phương thức & Endpoint | Dữ liệu gửi (Request) | Dữ liệu trả về (Response) | Trạng thái giao diện |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Danh sách banner** (`/banners`) | Xem danh sách banner, lọc trạng thái, tìm kiếm | `GET /api/v1/admin/banners` | Params: `page, limit, search, status, sortBy, sortOrder` | `{ data: Banner[], meta: PaginationMeta }` | Bảng banner với ảnh thumbnail xem trước, mã `BN01`, tiêu đề, liên kết, thứ tự, switch bật tắt trạng thái `ACTIVE`/`INACTIVE`. |
| **Tạo banner mới** (`/banners`) | Tải ảnh lên và điền thông điệp, liên kết | `POST /api/v1/admin/banners` | `{ title, subtitle, mediaId, linkUrl, sortOrder, status }` | `{ data: Banner }` | Upload ảnh qua `/admin/media` lấy `mediaId`. Cần quyền `banners.create`. |
| **Cập nhật banner** (`/banners`) | Chỉnh sửa thông tin, đổi ảnh, thay đổi thứ tự | `PATCH /api/v1/admin/banners/:id` | `{ version, title, subtitle, mediaId, linkUrl, sortOrder, status }` | `{ data: Banner }` | Cập nhật thông tin banner và thứ tự chạy trên web khách hàng. |
| **Xóa banner** (`/banners`) | Xóa banner khỏi hệ thống | `DELETE /api/v1/admin/banners/:id` | ID banner | `204 No Content` | Cần quyền `banners.delete`. |

---

## 2. Web khách hàng (`frontend/storefront`)

Web dùng API client chung, realm CUSTOMER, giao diện tiếng Việt responsive. Chỉ danh sách API thành công và rỗng mới hiển thị empty; lỗi có thông báo/thử lại. Tiền từ backend là chuỗi nguyên VND, hiển thị bằng BigInt; ngày giờ Asia/Ho_Chi_Minh. Route trực tiếp/back/forward được hỗ trợ qua SPA fallback.

| Route | API qua `@halora/api-client` | Hành vi |
|---|---|---|
| `/` | GET `/banners`, `/categories`, `/brands`, `/products` | Banner Carousel động hiển thị slide ảnh do admin đăng tải; Loại sản phẩm, thương hiệu, sản phẩm nổi bật và mới; không ảnh/dữ liệu giả |
| `/categories` | GET `/categories` | Phân trang, chuyển sang bộ lọc sản phẩm |
| `/products` | GET `/products`, `/categories`, `/brands` | Tìm tên/mã/SKU, lọc loại/thương hiệu/nổi bật, sắp xếp và phân trang trong URL |
| `/products/:id` | GET `/products/:id`; POST `/me/cart/items` | Ảnh thật, mô tả/thành phần/công dụng, chọn SKU và số lượng theo tồn hiện tại; yêu cầu login trước thêm giỏ |
| `/login` | POST `/auth/customer/login` | Gửi identifier/password/sessionTransport COOKIE; access trong bộ nhớ; cookie HttpOnly do server cấp; next nội bộ được kiểm tra |
| `/register` | POST `/auth/customer/register` rồi login cookie | Username, tên, email, điện thoại, mật khẩu 10–128 ký tự; tự đăng nhập sau thành công |
| `/forgot-password`, `/reset-password?token=…` | POST `/auth/customer/forgot-password`, `/reset-password` | SMTP thật, thông báo chung, token dùng một lần; reset xong yêu cầu login lại |
| Khôi phục phiên / đăng xuất | POST `/auth/customer/refresh`, `/logout` | Body `{sessionTransport:'COOKIE'}`; không token trong JSON; Web Locks điều phối nhiều tab, BroadcastChannel đồng bộ đổi tài khoản/đăng xuất |
| `/cart` | GET `/me/cart`; POST/PATCH/DELETE `/me/cart/items/*` | Chọn từng món/tất cả, đổi số lượng, xóa món/xóa giỏ có xác nhận; mutation version đúng từ giỏ; 409 tải lại |
| `/checkout?itemId=…` | GET `/me/addresses`, `/me/cart`; POST `/me/checkout/quote`, `/me/orders` | Chọn địa chỉ, COD/chuyển khoản, voucher, note; lấy quote thật và hiển thị từng khoản giảm/phí; xác nhận giá rồi đặt bằng quoteToken + Idempotency-Key |
| `/orders`, `/orders/:id` | GET `/me/orders`, `/me/orders/:id` | Lọc trạng thái, phân trang, snapshot sản phẩm/địa chỉ/tiền, thanh toán/hoàn tiền và lịch sử trạng thái |
| Hủy tại `/orders/:id` | POST `/me/orders/:id/cancel` | Chỉ PENDING_CONFIRMATION, version/reason, form xác nhận; cập nhật sau API thành công |
| `/account` | GET `/me/profile` | Hồ sơ khách hàng, liên kết đơn/địa chỉ/hồ sơ/mật khẩu và đăng xuất |
| `/account/profile` | GET/PATCH `/auth/profile` | FullName/email/phone/version; cập nhật tên header sau thành công, không sửa username/vai trò |
| `/account/change-password` | POST `/auth/change-password` | Mật khẩu hiện tại/mới/xác nhận; thành công thu hồi phiên và chuyển login |
| `/account/addresses`, `/new`, `/:id` | GET/POST `/me/addresses`; PATCH/DELETE `/me/addresses/:id` | CRUD địa chỉ, đặt mặc định, version khi sửa; thêm từ checkout quay lại checkout |

Các endpoint trong bảng có prefix `/api/v1`. Cookie CUSTOMER tên `haloraCustomerRefresh`, path `/api/v1/auth/customer`; STAFF vẫn dùng cookie riêng. Backend kiểm tra Origin/Fetch Metadata với COOKIE login/refresh/logout. TOKEN transport được giữ ở API để tương thích máy khách cũ; repository không còn app native. Web không lưu refresh token hoặc dữ liệu nghiệp vụ ở localStorage/sessionStorage. Chỉ marker không chứa payload/token cho lần đặt chưa rõ kết quả được giữ ở sessionStorage: reload yêu cầu kiểm tra lịch sử trước khi tạo lần đặt mới. Trong cùng màn, retry dùng lại nguyên payload và Idempotency-Key. Sửa input làm quote cũ mất hiệu lực; khi timeout chưa rõ kết quả thì khóa form đến khi xử lý lại lần đặt đó.

Trang cá nhân/giỏ/checkout/đơn/địa chỉ yêu cầu CUSTOMER. Backend kiểm tra quyền sở hữu; web quản trị tiếp tục dùng STAFF. Không có thay đổi schema hay nghiệp vụ giữ kho, đối soát hoặc snapshot.


## Khuyến mãi trong mua hàng (migration 010)

| Màn hình | API qua client dùng chung | Dữ liệu/hành vi bổ sung |
|---|---|---|
| Admin `/promotions` | PRODUCT/ORDER dùng POST/PATCH và điều kiện cũ; voucher một mã dùng POST `/admin/promotions/voucher-programs`, PUT `/admin/promotions/:id/voucher-program` | Voucher lưu metadata/cấu hình nguyên tử, chỉ một giới hạn và một trạng thái quản lý. Chương trình nhiều mã cũ giữ editor/API riêng vì giới hạn chương trình có phạm vi khác. |
| Admin `/promotions/:id` | CRUD `/product-rules`, `/order-rules`, `/vouchers` của chương trình | discountType PERCENT/FIXED, discountAmount, discountPercent; tiền cố định trên mỗi dòng PRODUCT; thống kê committedUses/maxUses. |
| Danh sách/Home | GET `/products` | discountedPriceFrom–discountedPriceTo là khoảng giá một đơn vị sau PRODUCT của các SKU ACTIVE, gồm SKU hết hàng. Khác giá hiển thị `200.000 ₫ - 400.000 ₫`, cùng giá hiển thị một mức; cả hai null khi không có SKU ACTIVE. originalPriceFrom và tỷ lệ giảm vẫn tương ứng đúng SKU có giá sau giảm thấp nhất. |
| Chi tiết sản phẩm | GET `/products/:id?quantity=N` | Chưa chọn SKU hiển thị cùng khoảng discountedPriceFrom–discountedPriceTo (luôn tính theo quantity=1). Đã chọn dùng giá gốc, discountedPrice, productDiscountAmount, lineTotal, discountPercent, promotionName; đổi số lượng tính lại, tổng dòng là số tiền chính xác. |
| Giỏ `/cart` | POST `/me/cart/quote` | items của các dòng đã chọn, voucherCode tùy chọn; trả items/amounts/discounts. Áp dụng/đổi/xóa voucher, recheck khi số lượng/selection thay đổi; không giữ lượt, không cần địa chỉ. |
| Checkout | POST `/me/checkout/quote` | Tự lấy lại quote khi input đổi, vẫn có nút cập nhật/thử lại; voucher từ cart truyền trong URL, có áp dụng/xóa. Sáu khoản tiền từ backend; quoteToken cần thiết khi đặt. |
| Đặt/sửa/hủy/xác nhận đơn | API orders hiện có | Kiểm tra lại ưu đãi, giữ/tiêu thụ/hoàn lượt trong transaction; không thay snapshot đơn đã chốt khi sửa cấu hình. |

Mọi đường dẫn API trong bảng có prefix `/api/v1`. Hợp đồng input cũ không gửi discountType/discountAmount vẫn là PERCENT. maxDiscountAmount hoặc maxUses bằng 0 khác null; không dùng toán tử fallback để biến 0 thành không giới hạn. Mã voucher được tự đặt như BEAUTY01, SALE10, WELCOME (1–255 ký tự), bỏ khoảng trắng đầu/cuối và chuẩn hóa hoa; không bắt buộc tiền tố VC. Tạo tự động vẫn cấp VC01, VC02…; mã trùng bị từ chối không phân biệt hoa/thường.


### Cập nhật thao tác khuyến mãi tại danh sách

- Nút Chỉnh sửa và mã KM mở một form tại `/promotions?edit=<id>`: metadata và trường cấu hình giảm giá theo loại; một nút Lưu thay đổi. Người chỉ có quyền đọc thấy nút Xem, không có nút lưu.
- Không có bảng ưu đãi, tìm kiếm, phân trang, Thêm ưu đãi hoặc Lưu ưu đãi riêng. PRODUCT có thể thêm dòng sản phẩm áp dụng ngay trong form. Các trường theo loại nằm ngay dưới loại/tên chương trình, trước mô tả/thời gian; bộ chọn Sản phẩm áp dụng hiện ở vùng đầu khi tạo mới. Voucher một mã dùng bốn nhóm và một discountValue. Chỉ giảm % hiện maxDiscountAmount, fixed bỏ khỏi state/payload. Xem chi tiết endpoint và tương thích tại [voucher-program-form.md](voucher-program-form.md).
- Dùng các API hiện có để nạp đủ điều kiện, lưu metadata và điều kiện thay đổi; khi lỗi một phần phải báo rõ và nạp dữ liệu thực tế. Điều kiện không đổi không phát sinh PATCH.
- Link cũ `/promotions/:id` redirect tới form trên danh sách; reload khôi phục chương trình đang mở.

### Danh sách sản phẩm dùng bộ nhớ

Các màn quản trị sản phẩm, đầu trang/trang chủ/danh sách khách hàng và Home của app tải đủ GET `/admin/products` hoặc `/products` (100 dòng/trang) cùng loại sản phẩm/thương hiệu. Tìm kiếm, bộ lọc, sắp xếp và phân trang sau đó xử lý trong RAM. Dòng công khai dùng `PublicProductListItem.searchSkus`; dòng quản trị dùng `AdminProductListItem.searchSkus` và `variantSummary`. Endpoint tìm kiếm phía server vẫn tương thích máy khách cũ. [Quy tắc và kiểm chứng](product-memory-search.md).

### Điều kiện giá khách hàng — 05/11/2026

`/products` web và Home Expo hỗ trợ >, <, >=, <=, =, ≠ hoặc Trong khoảng. API list vẫn nạp snapshot công khai như cũ; priceOperator/priceValue chỉ lưu URL web/state app và lọc chung trong API client 1.0.4, không gửi HTTP thêm hay thay đổi wire contract. Giá/còn hàng cùng SKU; minPrice/maxPrice legacy giữ nguyên ý nghĩa bao gồm hai đầu. Áp dụng validator trước thay kết quả và về trang đầu; bỏ chip xóa cả toán tử lẫn giá.

### Thanh trượt giá so sánh — 05/11/2026

Web /products và Home app thêm thanh trượt cạnh ô priceValue, cùng một state Money string, đồng bộ hai chiều trước khi Áp dụng. Bounds lấy từ snapshot hiện có và mở rộng theo giá nhập; không có endpoint, request HTTP hoặc DTO mới. Khôi phục bản áp dụng trả đúng giá/điều kiện trước đó, không bị ép theo bước kéo.
