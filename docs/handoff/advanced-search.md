# Tìm kiếm nâng cao quản trị

## Phạm vi và thao tác

Áp dụng trên 15 danh sách: tài khoản (dùng lại trong phân quyền), khách hàng, nhân viên, loại sản phẩm, thương hiệu, sản phẩm, nhà cung cấp, đơn hàng, hóa đơn, phiếu nhập, phiếu điều chỉnh, khuyến mãi/voucher, banner, tồn kho và lịch sử kho. Không thêm vào bảng con, bảng vai trò cố định, dashboard, báo cáo, storefront hoặc mobile.

Chọn **Tìm kiếm nâng cao**, thêm điều kiện/nhóm, chọn trường–toán tử–giá trị rồi **Áp dụng**. Nhóm dùng AND/OR; NOT phủ định một điều kiện hoặc cả nhóm. Nhóm lồng thể hiện bằng khung và thụt lề. Khung có thể thu gọn; sửa bản đang soạn không tự đổi kết quả và có nhãn chưa áp dụng. Dòng diễn giải cùng số điều kiện phản ánh bộ lọc đã áp dụng.

Kết quả = tìm nhanh AND bộ lọc hiện tại AND nhóm nâng cao. Áp dụng/xóa lọc về trang đầu; hóa đơn bỏ lựa chọn để không giữ chi tiết ngoài kết quả. Xóa điều kiện nâng cao giữ lọc cũ; Xóa toàn bộ bộ lọc xóa cả tìm nhanh/lọc cũ. State chỉ trong RAM của trang, không lưu localStorage hoặc thành bộ lọc cá nhân. Mỗi tab kho có state độc lập.

## Trường và ngữ nghĩa

Danh mục trường/nhãn/kiểu/toán tử cho mỗi tài nguyên nằm tại `packages/api-client/src/advanced-filter.ts` (`advancedFilterFields`). Đây là cấu hình tĩnh; không chứa dữ liệu nghiệp vụ. Trường tương ứng các giá trị hiển thị; không tìm theo UUID, mật khẩu, token, ảnh hoặc nút thao tác.

- Số, tiền, ngày và mã nghiệp vụ: `>`, `<`, `>=`, `<=`, `=`, `≠`. Cách viết `=<` của yêu cầu được thể hiện là `<=`; wire dùng `lte`. Tiền/số nguyên đi dưới dạng chuỗi, tối đa 18 chữ số; tiền không âm, số lượng biến động được âm. RAM dùng BigInt, SQL dùng numeric.
- Văn bản: bằng/khác/chứa/không chứa, Unicode NFC, không phân biệt hoa/thường và vẫn phân biệt dấu. `%`, `_`, dấu gạch chéo ngược là ký tự thường khi tìm chứa. Bộ lọc nhanh sản phẩm giữ cơ chế bỏ dấu hiện có; phép so sánh nâng cao phân biệt dấu.
- Mã/SKU chuẩn so sánh tiền tố, phần số cuối và toàn mã làm khóa phụ; HD99 trước HD100. Mã voucher tự đặt là văn bản; bảng voucher con nằm ngoài phạm vi. Trường SKU sản phẩm là tập SKU: bằng/chứa nghĩa là có ít nhất một SKU khớp; khác/không chứa nghĩa là không SKU nào khớp.
- Trạng thái/loại dùng enum nhưng nhãn trên giao diện bằng tiếng Việt. Vai trò bằng nghĩa là tài khoản có vai trò đó; khác nghĩa là không có, kể cả chưa gán vai trò. Backend xác định từ vai trò thực tế của tài khoản.
- Ngày là ngày lịch tại Asia/Ho_Chi_Minh, wire `YYYY-MM-DD`. Bằng nghĩa là trọn ngày; lớn hơn nghĩa là từ ngày kế tiếp. SQL chuyển timestamptz sang ngày Việt Nam; không đổi nghĩa bộ lọc from/to cũ.
- Trường nullable có Có giá trị/Chưa có giá trị; null khác chuỗi rỗng. Các phép so sánh thông thường với null là false trước khi áp dụng NOT. Tập rỗng khớp Chưa có giá trị; phép khác của tập vẫn có nghĩa là không chứa thành viên được chọn.
- Sản phẩm tách Giá thấp nhất/Giá cao nhất và Tổng tồn; dùng cùng tổng hợp tất cả SKU như bảng đang hiển thị. Loại sản phẩm/thương hiệu lọc theo tên từ snapshot đầy đủ. Nhân viên dùng Đã có tài khoản thay UUID. Hiệu lực khuyến mãi dùng trạng thái/thời gian với một mốc hiện tại chung cho truy vấn đếm và lấy trang.

Giới hạn 20 điều kiện, 3 tầng nhóm (tính cả nhóm gốc), 4 KiB giá trị JSON sau percent-encoding. Nhóm rỗng, trường/toán tử sai kiểu hoặc giá trị thiếu bị báo tại điều kiện; bộ lọc cũ vẫn giữ đến khi áp dụng hợp lệ. Request không hợp lệ trả 400 VALIDATION_ERROR với fieldErrors; không tự bỏ điều kiện.

## API và luồng dữ liệu

Các GET `/api/v1/admin/` sau nhận query `advancedFilter` tùy chọn: `accounts`, `customers`, `employees`, `categories`, `brands`, `products`, `suppliers`, `orders`, `invoices`, `goods-receipts`, `inventory-adjustments`, `promotions`, `banners`, `inventory/balances`, `inventory/movements`. Public, `/me`, bảng con và API báo cáo không nhận tham số này.

Wire là chuỗi JSON; API client nhận `AdminAdvancedQuery.advancedFilter` kiểu `AdvancedFilter` và tự JSON.stringify trước khi URLSearchParams mã hóa. Không đổi response hoặc các tham số cũ.

```json
{
  "kind": "group",
  "logic": "AND",
  "children": [
    { "kind": "condition", "field": "totalAmount", "operator": "gte", "value": "500000" },
    {
      "kind": "group", "logic": "OR",
      "children": [
        { "kind": "condition", "field": "status", "operator": "eq", "value": "POSTED" },
        { "kind": "condition", "field": "issuedAt", "operator": "isNull", "not": true }
      ]
    }
  ]
}
```

Node nhóm: kind, logic, children, not tùy chọn. Node điều kiện: kind, field, operator, value tùy chọn, not tùy chọn. Operator wire: eq/ne/gt/gte/lt/lte/contains/notContains/isNull/notNull. isNull/notNull không nhận value; boolean nhận boolean, các giá trị khác nhận string. Không nhận thuộc tính lạ.

`CatalogService.list` ghép bộ lọc sau điều kiện hiện hữu rồi dùng chung WHERE cho count và lấy trang. `core/advanced-filter.ts` chỉ dùng danh sách trường đã xác thực và biểu thức do server định nghĩa; mọi giá trị dùng tham số SQL. Quyền truy cập không nằm trong nhóm người dùng. Cột chỉ có ở kết quả trình bày (vai trò, tổng hợp sản phẩm, hiệu lực) có biểu thức SQL riêng. PostgreSQL 18 dùng collation builtin pg_unicode_fast cho lowercase Unicode và C cho thứ tự so sánh, không phụ thuộc locale database, không cần extension/migration.

Sản phẩm quản trị vẫn tải snapshot qua API client như trước, đánh giá cây trên toàn snapshot trong RAM trước phân trang. Thêm/sửa/áp dụng điều kiện không tải lại danh sách. Lỗi tải snapshot giữ quy trình lỗi/thử lại hiện có. Không có dữ liệu giả hoặc fallback thành công.

API nay phụ thuộc workspace API client để dùng cùng validator/vocabulary; build API client trước khi chạy API độc lập. `pnpm build` theo dependency và Dockerfile API đã thực hiện bước này. Docker build triển khai cả package phụ thuộc; không thay database.

## Kiểm chứng

- `pnpm --filter @halora/api-client test`: kiểm tra so sánh chính xác, nhóm/NOT, null, Unicode, ngày Việt Nam, giới hạn và tuần tự hóa.
- `pnpm --filter @halora/api run test:advanced-filter`: Node test/tsx, cần TEST_DATABASE_URL trên PostgreSQL 18 có quyền tạo database. Không cấu hình thì bỏ qua; không kết nối database ứng dụng để ghi dữ liệu thử.
- Suite tạo database `halora_test_<UUID>` ngẫu nhiên, cài schema snapshot hiện có vào database trống, bootstrap tài khoản ngẫu nhiên chỉ trong database thử, thêm bản ghi kiểm thử và xóa cả database trong finally. Không đổi schema.sql hoặc database nguồn.
- Đối chiếu từng trường/toán tử giữa SQL và RAM, tổng/phân trang, AND/OR/NOT, ký tự literal, quyền, request sai, API client thật và biên số/ngày/mã.
- Bật HALORA_BROWSER_TEST=true để kiểm tra Chrome thật: các danh sách, validation, áp dụng/xóa, nhóm OR/NOT, hai tab kho, sản phẩm không tăng request và hóa đơn main–sub. Ảnh QA trong `.local/advanced-search-*.png` được Git bỏ qua.

Kết quả thực tế và giới hạn môi trường ghi tại [verification.md](verification.md). Build không xác nhận Docker hoặc nghiệm thu trình duyệt.
