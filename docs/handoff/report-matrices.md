# Báo cáo & Thống kê theo ma trận chứng từ

## Quy tắc tính

Chỉ chứng từ POSTED được tính. Tổng thu là tổng tiền hàng gốc của hóa đơn theo issuedAt; tổng chi là tổng phiếu nhập theo postedAt. Lợi nhuận = thu − chi, có thể âm. Phí giao hàng, giảm giá cấp đơn, thực thu/hoàn tiền và giá vốn hàng đã xuất không tham gia ba dòng này. Đây là cách tính theo tổng chứng từ đã được người dùng chọn.

Tổng hợp/nhân viên/khách hàng lấy tổng đầu chứng từ. Sản phẩm lấy sum(quantity) và sum(line_total) theo product_id trên dòng hóa đơn hoặc phiếu nhập; nhiều SKU của cùng sản phẩm được gộp. Không ghép nhiều dòng vào header rồi sum header. Gom nhóm bằng UUID, hiển thị mã và tên snapshot mới nhất trong khoảng; không lấy tên hồ sơ hiện tại để sửa nhãn lịch sử. Đối tượng ngừng hoạt động có phát sinh vẫn có dòng; đối tượng không phát sinh cả khoảng không có dòng. Những kỳ trống của dòng đã có phát sinh là 0 sau khi API thành công.

Khoảng ngày gồm cả a và b theo Asia/Ho_Chi_Minh; SQL chuyển thành `[a 00:00 VN, ngày sau b 00:00 VN)`. Quý là quý dương lịch. MONTH/QUARTER chọn một năm, YEAR từ năm–đến năm tối đa 10 năm. Mặc định Tổng hợp/Sản phẩm theo quý năm hiện tại; Nhân viên/Khách hàng theo ba năm gần nhất. Phân trang mặc định 20, tối đa 100 dòng; tổng toàn bộ được tính trước phân trang trong cùng snapshot READ ONLY REPEATABLE READ.

## Bốn tab

| Tab | Kỳ | Nguồn | Nội dung |
|---|---|---|---|
| Tổng hợp | RANGE/MONTH/QUARTER/YEAR | BOTH, không chọn riêng | Ba dòng Tổng thu/Tổng chi/Lợi nhuận; các cột kỳ và tổng cộng |
| Theo nhân viên | YEAR | INVOICE hoặc GOODS_RECEIPT | Nhân viên lập × năm, tổng dòng và tổng cuối bảng |
| Theo khách hàng | YEAR | INVOICE | Khách hàng của đơn liên kết hóa đơn × năm, tổng dòng/cột |
| Theo sản phẩm | QUARTER/YEAR | INVOICE hoặc GOODS_RECEIPT | Sản phẩm × kỳ, mỗi kỳ có số lượng và thành tiền; tổng theo cả hai đại lượng |

Cột mã/tên cố định bên trái, bảng rộng cuộn trong vùng bảng; độ rộng ô tiền tăng theo giá trị để không bẻ nhỏ số tiền lớn. Bộ lọc mỗi tab được giữ trong RAM khi chuyển tab; đổi điều kiện về trang đầu. Trạng thái tải/lỗi/thử lại dùng API thật; chủ động báo lỗi khi làm mới offline thay vì chờ âm thầm. Không có biểu đồ, kỳ so sánh hoặc dữ liệu thay thế từ báo cáo cũ.

## API và kiểu dữ liệu

- GET `/api/v1/admin/reports/summary`, `/employees`, `/customers`, `/products`: quyền reports.read.
- GET `/api/v1/admin/reports/{reportType}/export?format=xlsx|pdf`: quyền reports.export, type chỉ một trong bốn tên trên; xuất toàn bộ kết quả, tối đa 10.000 dòng.
- POST `/api/v1/admin/reports/excel/read`: quyền reports.read; multipart file `.xlsx` tối đa 10 MB, trả ma trận đã kiểm tra, không ghi dữ liệu.

ReportQuery: `grain`, `source`, `from`, `to`, `year`, `fromYear`, `toYear`, `page`, `limit`. RANGE chỉ nhận cặp from/to dạng YYYY-MM-DD, MONTH/QUARTER nhận year, YEAR nhận fromYear/toYear. Không nhận hỗn hợp ngày/năm hoặc nguồn không phù hợp loại báo cáo; không còn compareFrom/compareTo/các bộ lọc của báo cáo cũ.

ReportMatrix gồm type/title/source/grain/from/to/generatedAt, periods, rows, totals, meta. Mỗi period có key/label/from/to. Mỗi dòng có key/id/code/name, mảng values tương ứng chính xác thứ tự periods và total. Cell có amount là chuỗi số nguyên VND chính xác, quantity là số nguyên không âm khi type=products. totals là tổng trên toàn tập của báo cáo theo đối tượng; summary có totals=null vì ba chỉ tiêu không được cộng lẫn nhau.

ReportAmount khác Money: được âm và được vượt 18 chữ số khi tổng hợp nhiều chứng từ. PostgreSQL numeric, BigInt và định dạng VND theo BigInt tránh Number rounding. Số lượng tổng hợp phải trong phạm vi số nguyên JSON/JavaScript chính xác; vượt giới hạn báo lỗi, không làm tròn.

DashboardService và DashboardData được tách riêng, giữ endpoint `/admin/dashboard`, chỉ tiêu, series và bảng đơn như trước. Sáu endpoint báo cáo sales/payments/inventory/purchases/promotions/activity đã gỡ (404); tên cũ trong export bị từ chối (400). Không giữ dispatcher/alias hoặc phương thức getSales/getPayments/... trong API client. Các tiện ích biểu đồ còn được dashboard dùng và PDF hóa đơn/phiếu nhập vẫn giữ.

## Excel và PDF

Workbook mới có Thông tin, Báo cáo và metadata `_halora` phiên bản 1. Mã nội bộ/ID nằm ở cột ẩn, không dùng để ghi dữ liệu trở lại hệ thống. Hai dòng tiêu đề thể hiện kỳ và đơn vị; cột mã/tên được cố định, tổng có định dạng riêng. Ô tiền đến 15 chữ số dùng số nguyên, lớn hơn giữ chuỗi. Tổng là giá trị backend đã tính, không dùng công thức Excel. Tên dài được tăng chiều cao dòng.

Đọc file kiểm tra ZIP và giới hạn giải nén trước khi đưa vào ExcelJS; chỉ workbook Halora đúng phiên bản/cấu trúc/kỳ được chấp nhận. Không nhận mã hóa, macro, tệp nhúng, liên kết ngoài, công thức hoặc XML entity declarations. Kiểm tra kiểu ô, số dòng/cột, mã trùng, tổng từng dòng/từng kỳ/toàn bộ, thu − chi = lợi nhuận và số tiền lớn mất độ chính xác. Lỗi nêu dòng/cột hoặc vị trí. File hỏng không thay dữ liệu đang xem.

File chỉ ở RAM. Đường đọc Excel được loại khỏi cache idempotency vì nội dung multipart không phải JSON fingerprint; gửi cùng header cũng không lưu hay trả nhầm file cũ. Không thêm bảng, session hay bản ghi nghiệp vụ khi đọc. Giao diện có nhãn Báo cáo từ Excel, phân trang cục bộ, quay lại dữ liệu hệ thống. Khi xem file, nút xuất dữ liệu hệ thống bị vô hiệu hóa để không xuất nhầm nguồn; không có chức năng nhập chứng từ hoặc chuyển đổi file ngoại tuyến.

PDF A4 ngang, font Noto Sans hiện có, tiêu đề/nguồn/khoảng ngày/đơn vị/thời điểm/số trang. Mỗi phần tối đa bốn kỳ, hoặc hai kỳ cho sản phẩm có số lượng/tiền. Lặp lại mã/tên, tổng cộng và tiêu đề khi chia phần/trang. Nội dung được đo và xuống dòng, không dùng ellipsis. Dòng vượt chiều cao trang được nối sang trang sau; chân trang không tự sinh trang trắng. Các bản xuất dùng cùng bộ tổng hợp và snapshot với toàn bộ dữ liệu, không chỉ trang đang xem.

## Vận hành và kiểm chứng

Không đổi schema hoặc bộ quyền; không reset database. API/admin phải triển khai cùng đợt và tải lại trang vì hợp đồng báo cáo thay đổi. Backend dùng native ESM API client; build package trước API. Jest cần VM modules để kiểm thử dynamic import; script test đã cấu hình. Dùng:

```powershell
pnpm --filter @halora/api-client test
pnpm --filter @halora/api exec node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/report-contract.test.ts
# TEST_DATABASE_URL: PostgreSQL 18 cho phép tạo database riêng; bật HALORA_BROWSER_TEST=true để kiểm tra Chrome
pnpm --filter @halora/api run test:reports
pnpm build
pnpm typecheck
docker compose config --quiet
```

Suite báo cáo tạo database halora_test_<UUID>, cài schema snapshot hiện tại vào database trống, tạo chứng từ qua API và đặt mốc lịch kiểm thử chỉ trong database thử. Dùng khoảng tương lai để không gộp dữ liệu thật được phục hồi từ snapshot vào các kết quả kỳ vọng. Database được xóa trong finally. Không ghi dữ liệu thử lên database ứng dụng hoặc sửa schema.sql.

Bao phủ: ranh giới ngày/quý/năm/năm nhuận, POSTED/nháp/hủy, số tiền âm/vượt 18 chữ số, header/line không nhân bản, nhiều SKU, snapshot/ngừng hoạt động, tổng trước phân trang, Excel mở lại chính xác/tệp lỗi/giới hạn/công thức/liên kết/không ghi DB, PDF nhiều trang, quyền và endpoint cũ, dashboard/chứng từ PDF, API client và trình duyệt. Ảnh/file QA trong `.local/reports-qa` được Git bỏ qua. Kết quả thực tế và trạng thái Docker xem [verification.md](verification.md).
