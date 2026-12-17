# Tìm kiếm sản phẩm bằng danh sách trong bộ nhớ

Áp dụng cho web quản trị, web khách hàng và Halora Mobile. Phạm vi là danh sách sản phẩm; các màn đơn hàng, nhân viên, khách hàng giữ luồng hiện tại.

## Cách hoạt động

1. Lần đầu mở ứng dụng khách hàng hoặc vào quản lý sản phẩm, API client tải đủ các trang sản phẩm, loại sản phẩm và thương hiệu với `limit=100`, `sortBy=createdAt`, `sortOrder=desc`. Không gửi từ khóa/bộ lọc của giao diện trong các request này.
2. Chỉ công bố snapshot sau khi mọi trang thành công. Kiểm tra tổng dòng, phân trang và ID trùng để phát hiện danh sách bị thay đổi/thiếu trong lúc tải. Nếu thất bại, giữ snapshot hoàn chỉnh trước đó hoặc hiện lỗi/thử lại khi chưa có snapshot.
3. Tạo chỉ mục tên, mã sản phẩm, SKU và thương hiệu một lần cho mỗi snapshot. Chuẩn hóa chữ thường, dấu tiếng Việt, `đ` và khoảng trắng; `%`/`_` là ký tự thông thường.
4. Từ khóa và bộ lọc chỉ thay đổi kết quả `filter`/`sort`/`slice` trong RAM. `useMemo` giữ kết quả khi đầu vào không đổi; mảng gốc và các đối tượng sản phẩm không bị sửa. Lọc toàn bộ danh sách trước khi phân trang.
5. Quản trị lọc ngay khi gõ; đầu trang web khách hàng hiện tối đa 5 gợi ý từ 2 ký tự; trang danh sách khách hàng và app giữ thao tác Tìm/Enter. Tất cả đều lọc trong RAM.

Mỗi ứng dụng/phiên chạy có RAM riêng. TanStack Query chia sẻ dữ liệu và request đang tải giữa các component trong cùng ứng dụng; không chia sẻ RAM giữa hai web, các tab hay điện thoại. Không lưu danh sách xuống localStorage, AsyncStorage hay file JSON.

## Làm mới và độ chính xác

- Cache mới trong 5 phút; giữ 30 phút sau khi không còn component sử dụng. Vào lại màn sản phẩm khi cache cũ sẽ tải lại; Home của app kiểm tra khi được focus vì tab có thể vẫn mounted.
- Không có polling, tải lại khi focus cửa sổ hoặc khi gõ từ khóa. Nút Làm mới chủ động tải snapshot mới. Snapshot dùng `networkMode=always` để làm mới khi offline trả lỗi rõ ràng thay vì chờ kết nối trở lại.
- Quản trị vô hiệu hóa cache sau sửa sản phẩm/biến thể/ảnh, loại sản phẩm/thương hiệu, xác nhận/hủy đơn và ghi nhận nhập/điều chỉnh kho. Đăng xuất/đổi tài khoản xóa cache quản trị.
- Snapshot công khai giống nhau giữa khách vãng lai và người đăng nhập nên được giữ khi phiên CUSTOMER thay đổi; toàn bộ query/mutation riêng vẫn bị xóa. Điều này tránh hủy lượt tải nhiều trang khi khôi phục phiên ẩn danh nhận 401.
- Thay đổi từ thiết bị/ứng dụng khác được thấy khi làm mới hoặc quay lại màn với cache cũ. Nếu làm mới lỗi, giữ dữ liệu cũ kèm thông báo chưa cập nhật.
- Giá dùng BigInt khi so sánh VND. Danh sách mới nhất giữ thứ tự API `createdAt DESC, id ASC`; sắp xếp mã dùng thứ tự số (SP99 trước SP100).
- Giá/tồn trong danh sách là thông tin đã tải. Chi tiết, giỏ hàng, báo giá và đặt hàng tiếp tục được backend kiểm tra; không dùng cache để quyết định giá thanh toán hay khả năng bán.

## Hợp đồng và vị trí source

- `packages/api-client/src/catalog-memory.ts`: `loadAllPages`, `loadCatalogSnapshot`, `normalizeProductSearch`, `selectCatalogProducts`, `paginateProducts` và cấu hình vòng đời cache.
- `frontend/admin/src/pages/products/catalog-memory.ts`: snapshot quản trị; `ProductsPage.tsx` lọc/sắp xếp/phân trang bằng `useMemo`, không còn gọi biến thể theo từng dòng.
- `frontend/storefront/src/catalog-memory.ts`: snapshot công khai dùng chung cho đầu trang, trang chủ và danh sách; `search.tsx` dựng gợi ý từ snapshot.
- App: `src/data/repositories/halora.ts` tải snapshot qua API client; `src/presentation/hooks/catalog-memory.ts` quản lý cache; `src/presentation/screens/home.tsx` hiển thị kết quả cục bộ. Mobile là repository riêng trong `halora-mobile`, dùng gói `vendor/halora-api-client-1.0.3.tgz` và lockfile đã đối chiếu SHA-512.
- Hai endpoint danh sách giữ URL/tham số cũ. `PublicProductListItem` thêm `searchSkus`; `AdminProductListItem` thêm `searchSkus` và `variantSummary` (số SKU, tổng tồn, giá thấp/cao). Mảng SKU và số liệu quản trị gồm SKU ngừng hoạt động, khớp tìm SKU hiện hành. Không đổi response chi tiết/CRUD.
- Backend `backend/api/src/modules/catalog/catalog.service.ts`: `CrudService.list()` (`core/crud.ts`) tạo điều kiện; phần riêng sản phẩm nằm trong `productList()` `ILIKE`, chạy `SELECT count(*)` và `SELECT ... LIMIT ... OFFSET`; `productListData()` lấy SKU/tổng hợp bằng một truy vấn gộp theo trang. Endpoint công khai còn chạy tính giá khuyến mãi. `backend/api/src/core/db.ts`, phương thức `Database.query()`, là nơi gọi `.query(sql, params)` xuống PostgreSQL.

Không cần thay schema, dữ liệu nghiệp vụ hoặc endpoint mới. Máy chủ phải được cập nhật cùng các client để có trường SKU; thiếu dữ liệu này sẽ hiện lỗi cập nhật máy chủ, không âm thầm tìm thiếu SKU.

## Kiểm chứng

- `pnpm --filter @halora/api-client run test`: chuẩn hóa, tải nhiều trang, lỗi/thiếu/trùng/thay đổi trang, tìm tên/mã/SKU/thương hiệu, ký tự `%`/`_`, sắp xếp giá nguyên lớn và không sửa snapshot.
- `backend/api/test/catalog-memory.integration.test.ts`: tạo dữ liệu trong PostgreSQL có tên ngẫu nhiên và xóa sau kiểm thử; đối chiếu API, SKU ngừng hoạt động, số liệu biến thể và sản phẩm ngoài trang 100 dòng đầu.
- Bật `HALORA_BROWSER_TEST=true` để kiểm tra hai web bằng Chrome thật và đếm request trước/sau gõ, Enter, lọc, sắp xếp, chuyển trang và Làm mới. `HALORA_MOBILE_BROWSER_TEST=true` kiểm tra màn Home thực của app qua Expo Web/Metro, không phải máy Android/iOS.
- Các bài tích hợp dùng `TEST_DATABASE_URL` có quyền tạo database riêng. Không chạy thao tác tạo/xóa dữ liệu kiểm thử trên database nghiệp vụ nguồn.

Giới hạn: tải đủ danh sách tốn RAM và thời gian ban đầu tỷ lệ với số sản phẩm/SKU. Cách này phục vụ quy mô vừa phải của đồ án; khi dữ liệu lớn cần đánh giá lại tìm kiếm phía server. Việc gõ từ khóa không truy vấn database; tải ban đầu/làm mới vẫn truy vấn database.

## Tìm kiếm nâng cao phía khách hàng (05/11/2026)

Xem [hướng dẫn tìm kiếm nâng cao](advanced-search.md). PublicProductListItem thêm filterVariants cho từng SKU đang bán, gồm discountedPrice và inStock. Bộ nạp web/app bật requirePublicFilters; thiếu metadata hiển thị lỗi cập nhật máy chủ. LocalProductQuery hỗ trợ nhiều loại/thương hiệu, loại trừ và khoảng giá/còn hàng trên cùng SKU. Không thêm request khi lọc, không thay vòng đời cache. Admin chỉ giữ tìm nhanh/bộ lọc thường; API advancedFilter quản trị vẫn tương thích.
