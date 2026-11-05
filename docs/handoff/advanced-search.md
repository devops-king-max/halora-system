# Tìm kiếm nâng cao sản phẩm cho khách hàng

## Phạm vi

Có tại `/products` trên web khách hàng và Home của app Expo trong repository riêng `halora-mobile`. Khách vãng lai và khách đăng nhập dùng cùng dữ liệu công khai. Không thêm vào lịch sử đơn, giỏ hàng hoặc hóa đơn. Đã gỡ giao diện/hook/query tìm kiếm nâng cao trên toàn bộ 15 danh sách admin; tìm nhanh, lọc thường, sắp xếp và phân trang quản trị tiếp tục hoạt động.

## Cách dùng và ý nghĩa

- Bấm **Tìm kiếm nâng cao**. Web mở panel bên phải, dưới 768px toàn màn hình; app mở biểu mẫu toàn màn hình, có vùng an toàn và hỗ trợ bàn phím.
- Chọn nhiều loại sản phẩm/thương hiệu từ danh sách API. Một sản phẩm phải thuộc một trong các loại đã chọn và một trong các thương hiệu đã chọn; bỏ trống một mục nghĩa là không giới hạn mục đó.
- Điều kiện giá gồm >, <, >=, <=, =, ≠ và Trong khoảng, dùng giá một đơn vị sau khuyến mãi sản phẩm. Phép so sánh có một ô giá bắt buộc; khoảng có hai đầu bao gồm và hỗ trợ chỉ nhập một đầu. Không áp ưu đãi đơn hàng/voucher vào giá lọc.
- Phải có ít nhất một biến thể đang bán có giá thực sự thỏa điều kiện. Với ≠, sản phẩm vẫn được hiển thị nếu có một SKU khác mức giá, kể cả khi SKU còn lại bằng mức giá đó. Hai biến thể 100.000 và 900.000 đồng không khớp khoảng 400.000–600.000 đồng.
- Bật **Chỉ sản phẩm còn hàng** yêu cầu chính biến thể khớp giá còn mua được: tồn lớn hơn ngưỡng giữ lại của SKU. Không ghép giá của biến thể này với tồn của biến thể khác. Không có biến thể đang bán thì không khớp lọc giá/còn hàng.
- **Loại trừ** thu gọn, cho bỏ loại sản phẩm và thương hiệu. Loại trừ thắng lựa chọn bao gồm; bộ lọc mâu thuẫn trả kết quả rỗng, không tự nới điều kiện.
- Giữ chọn sản phẩm nổi bật; kết hợp với từ khóa tìm tên/mã/SKU/thương hiệu hiện có. Các thẻ tiêu chí thể hiện bản đã áp dụng, bỏ từng thẻ chỉ xóa tiêu chí tương ứng. UUID không hiển thị cho người dùng.
- Khi lọc giá, thẻ sản phẩm có thêm **Biến thể phù hợp** với khoảng giá của những biến thể khớp. Khoảng giá chung trên sản phẩm và giá giao dịch vẫn do backend quyết định.
- Không hiện thuật ngữ logic kỹ thuật, biểu thức hoặc chức năng tự tạo nhóm.

## Bản soạn và lưu trạng thái

Đóng biểu mẫu giữ bản soạn. Áp dụng kiểm tra số tiền nguyên không âm tối đa 18 chữ số và khoảng đúng thứ tự, rồi đưa về trang đầu. Lỗi ở trường giá được focus để sửa, không thay kết quả hiện tại. Khôi phục bản đang áp dụng chỉ khôi phục biểu mẫu. Xóa lọc nâng cao giữ từ khóa/sắp xếp; Xóa tất cả xóa thêm từ khóa, về trang đầu và giữ sắp xếp.

Web lưu tiêu chí đã áp dụng trong URL: categoryId/brandId có thể lặp, excludeCategoryId/excludeBrandId là phần loại trừ, minPrice/maxPrice/inStock/isFeatured là lựa chọn khác. Sáu phép so sánh dùng priceOperator (gt/lt/gte/lte/eq/ne) và priceValue; hai trường phải đi cùng nhau và không trộn với minPrice/maxPrice. URL sai/lặp toán tử hoặc thiếu giá báo lỗi, không bỏ qua để trả danh sách rộng hơn. Bỏ chip giá so sánh xóa cả toán tử lẫn giá. Đổi về Trong khoảng gỡ điều kiện đơn; chuyển sang phép so sánh gỡ hai đầu khoảng khỏi bản soạn. Các link một categoryId/brandId cũ vẫn hoạt động. Tải lại, Back/Forward khôi phục từ URL; URL sai hiển thị lỗi và cho sửa/xóa, không hiển thị kết quả rộng hơn. App giữ state trong phiên Home khi mở sản phẩm rồi quay lại; các chip loại sản phẩm và biểu mẫu dùng cùng state.

Không ghi snapshot vào localStorage/AsyncStorage hoặc file JSON. Không có kết quả chỉ sau tải thành công; lỗi tải có thông báo/thử lại. Làm mới thất bại giữ snapshot hoàn chỉnh cũ kèm thông báo chưa cập nhật.

## API, package và triển khai

GET `/api/v1/products` giữ endpoint/query cũ; không nhận `advancedFilter` quản trị. PublicProductListItem thêm `filterVariants: { discountedPrice: Money; inStock: boolean }[]` bắt buộc, chỉ chứa biến thể ACTIVE. Backend tính giá bằng cùng quy tắc giá ưu đãi hiện có; inStock dùng stock_quantity > low_stock_threshold. Không trả giá vốn, nhà cung cấp hoặc số lượng kho trong trường mới; không thay schema.sql. PublicProductSummary/chi tiết không bắt buộc thêm trường này.

Package API client 1.0.5 chứa CustomerProductFilters, validator, chuyển đổi URL, thẻ tiêu chí và bộ đánh giá chung. LocalProductQuery hỗ trợ categoryIds/brandIds/excludedCategoryIds/excludedBrandIds/minPrice/maxPrice/priceOperator/priceValue/inStock; lựa chọn mới áp dụng trên snapshot trước sắp xếp/phân trang, không truyền lọc UI vào request tải snapshot. Bộ nạp công khai bật requirePublicFilters; thiếu/sai metadata phải báo cập nhật máy chủ. Quản trị giữ bộ nạp cũ và không yêu cầu metadata công khai.

Mobile dùng vendor/halora-api-client-1.0.5.tgz cùng package-lock.json. Domain re-export quy tắc/type, data gọi API client, presentation dùng domain; không gọi HTTP từ component. Cập nhật API trước hai client mới. Mobile là repository riêng bị Git repo hệ thống bỏ qua, phải bàn giao thay đổi ở cả hai repository.

API advancedFilter của 15 danh sách quản trị cùng types/validator/compiler SQL vẫn giữ để tương thích máy khách cũ, không còn giao diện sử dụng. Các kiểm thử SQL/quyền/giới hạn cho API cũ được giữ.

## Kiểm chứng

- pnpm --filter @halora/api-client test: so sánh giá/còn hàng trên cùng biến thể, giá lớn, khoảng một/hai đầu, chọn nhiều/loại trừ, URL, chip, metadata thiếu và cache.
- pnpm --filter @halora/api run test:advanced-filter: API cũ tương thích và suite customer-product-search.integration.mts. TEST_DATABASE_URL phải trỏ PostgreSQL 18 cho phép tạo database riêng ngẫu nhiên; suite xóa database trong finally.
- HALORA_BROWSER_TEST=true kiểm tra web khách hàng và admin; HALORA_MOBILE_BROWSER_TEST=true kiểm tra app thực qua Expo Web/Metro. Không coi kiểm tra Expo Web là nghiệm thu Android/iPhone.
- Mobile chạy typecheck, lint, check:layers và test thuần; bundle Android/iOS để kiểm tra tương thích đóng gói. Ảnh QA thuộc .local/customer-search-* được Git bỏ qua.

Kết quả thực tế, Docker và giới hạn thiết bị ghi tại verification.md và tài liệu kiểm chứng của mobile.

## Bổ sung toán tử giá — 05/11/2026

Web chọn phép so sánh bằng select; app dùng nhóm radio bảy lựa chọn, không thêm native dependency. Nhãn tiếng Việt và chip có ký hiệu so sánh. Validator/evaluator/helper đổi chế độ dùng chung; tiền so sánh BigInt, không đổi > thành >= bằng cộng 1. Giá và còn hàng luôn kiểm tra trên cùng SKU ACTIVE trước phân trang. Chỉ đổi client và biểu mẫu; không thêm trường kho hay giá vốn công khai, không đổi schema hoặc payload API. Các tham số priceOperator/priceValue thuộc URL web/state app, không gửi vào GET /products. Khi triển khai build lại storefront/mobile để nhận client vendor 1.0.4.

## Thanh trượt Giá cần so sánh — 05/11/2026

Các phép đơn có thanh trượt và ô nhập cùng dùng draft.priceValue. Chế độ mặc định Trong khoảng có hai thanh trượt ngay dưới Giá thấp nhất và Giá cao nhất, mỗi thanh đồng bộ với ô nhập tương ứng. Kéo cập nhật ô nhập ngay trong khi kéo; nhập tay di chuyển núm tương ứng. Chọn 0, kể cả khi ô đang trống, ghi đúng 0; xóa ô không tự thay bằng 0.

Giới hạn ban đầu từ 0 đến giá sau ưu đãi lớn nhất trong toàn bộ SKU ACTIVE của snapshot, gồm SKU hết hàng. Không lấy max từ trang kết quả đang lọc. Nhập giá lớn hơn làm mở rộng giới hạn; khoảng được giữ trong lúc kéo để núm không nhảy ngược. Bản ghi nhớ chỉ là state UI và được đặt lại khi áp dụng bộ lọc, không lưu lâu dài. Khi chưa có snapshot thanh trượt bị khóa, không giả lập khoảng giá; snapshot rỗng/toàn giá 0 khóa thanh trượt cho tới khi nhập một mức dương. Ô nhập vẫn giữ đầy đủ 18 chữ số, không ép về bước kéo.

Client 1.0.5 ánh xạ vị trí nguyên tối đa 1000 mốc sang giá nguyên VND bằng BigInt, làm tròn tới đồng gần nhất. Chỉ vị trí núm dùng Number; tiền không đi qua Number. Web dùng input range có bàn phím; mobile dùng @react-native-community/slider 5.2.1 cài bằng Expo install cho SDK 58, có trong Expo Go. Kéo/nhập không gọi API, không đổi kết quả trước khi Áp dụng. Giữ nguyên sáu toán tử, URL và quy tắc cùng SKU còn hàng.
