# Rà soát trường tùy chọn trên web quản trị

Ngày rà soát: 19/10/2026. Phạm vi: toàn bộ form tạo, chỉnh sửa và xác nhận nghiệp vụ trong `frontend/admin/src/pages`, cùng các thành phần upload ảnh dùng chung.

## Quy ước gửi dữ liệu

- Trường nullable bắt buộc có mặt trong OpenAPI: gửi `null` khi chưa nhập hoặc đã xóa, không để `undefined` làm mất trường khi chuyển JSON.
- Trường tùy chọn nhưng không nullable: bỏ khỏi request khi trống. Riêng sửa ghi chú hóa đơn gửi chuỗi rỗng để xóa nội dung theo `InvoiceUpdateInput`.
- SKU trống: bỏ khỏi request để backend cấp tự động. Voucher một mã bắt buộc có mã trước khi lưu; nút tạo mã gọi API cấp mã rồi điền vào form. API voucher cũ vẫn hỗ trợ bỏ mã để tương thích.
- Không thay `0` hoặc `false` bằng `null`, không thêm giá trị nghiệp vụ thay cho trường bắt buộc.
- Tiền VND dùng chuỗi chữ số, không có dấu phân cách. Quy tắc tại ô nhập dùng chung trong `frontend/admin/src/utils/form.ts`.
- Lỗi trường của API được gắn vào form tạo/sửa tương ứng; đường dẫn như `items.0.variantId` được chuyển thành tên trường mảng của Ant Design.

## Kết quả đối chiếu form với OpenAPI

| Form | Trường được để trống | Cách xử lý / kết quả rà soát |
|---|---|---|
| Loại sản phẩm: thêm/sửa | Mô tả | Sửa: luôn gửi `description: null` nếu trống; trước đây tạo mới bị thiếu trường |
| Thương hiệu: thêm/sửa | Mô tả, ảnh đại diện | Sửa mô tả như trên; ảnh chưa chọn được bỏ khỏi request, ảnh hiện có giữ nguyên |
| Sản phẩm: thêm/sửa | Mô tả, thành phần, công dụng, ảnh đại diện | Sửa: ba trường văn bản trống gửi `null`; ảnh chưa chọn được bỏ khỏi request; nổi bật mặc định `false` |
| Sản phẩm không có biến thể: tạo | Giá vốn tham khảo | Giá bán bắt buộc; giá vốn trống gửi `initialVariant.referenceCostPrice: null`, 0 giữ nguyên; chọn nhiều biến thể thì bỏ initialVariant khỏi request |
| Biến thể: thêm/sửa | SKU, màu sắc, dung tích, khối lượng, giá vốn tham khảo | SKU trống bỏ khỏi request; quy cách/giá vốn trống gửi `null`; giá vốn `0` vẫn là `"0"` |
| Ảnh sản phẩm | Biến thể, chú thích, thứ tự | Gửi `null` cho biến thể/chú thích, thứ tự trống về 0; sửa nhãn và thông báo yêu cầu tải tệp ảnh, vì tệp là bắt buộc |
| Banner: thêm/sửa | Phụ đề, liên kết, thứ tự | Phụ đề/liên kết trống gửi `null`, thứ tự trống về 0; bổ sung quy tắc bắt buộc trạng thái để nhãn không gây hiểu nhầm |
| Chương trình khuyến mãi: thêm/sửa | Mô tả, tổng lượt | Mô tả trống gửi `null`; tổng lượt `null` khác 0; giữ ngày, tên, loại và trạng thái bắt buộc |
| Điều kiện theo sản phẩm | Biến thể, trần giảm | Biến thể/trần trống gửi `null`; trần 0 giữ nguyên |
| Điều kiện theo hóa đơn | Trần giảm | Trống gửi `null`; trần 0 giữ nguyên |
| Voucher một mã | Trần giảm theo %, tổng lượt, đơn tối thiểu | Mã bắt buộc (tự đặt như BEAUTY01 hoặc tạo tự động VC…), 1–255 ký tự, chuẩn hóa hoa, không bắt buộc tiền tố; một giá trị giảm > 0; fixed bỏ hẳn trần khỏi form/state/payload. Tổng lượt trống là null, 0 giữ nguyên; tối thiểu trống về 0; mỗi khách là số nguyên dương mặc định 1. Không có mô tả hay trạng thái mã riêng |
| Nhà cung cấp: thêm/sửa | Không có trường tùy chọn trong form hiện tại | Tên, người liên hệ, điện thoại, email, địa chỉ và trạng thái đều bắt buộc, khớp hợp đồng |
| Liên kết SKU của nhà cung cấp | Không có trường tùy chọn trong form hiện tại | SKU, giá vốn báo giá, trạng thái bắt buộc; sửa chỉ gửi trường được phép trong PATCH; giá vốn 0 hợp lệ |
| Nhân viên: thêm/sửa; cấp tài khoản | Vai trò khi cấp tài khoản | Hồ sơ nhập họ tên, điện thoại, email và trạng thái; tài khoản nhập thêm thông tin đăng nhập bắt buộc. Không có ô chức vụ/vị trí riêng; vai trò được gán qua `roleIds`, không tạo email, điện thoại hoặc mật khẩu thay thế |
| Gán vai trò nhân viên/tài khoản | Có thể không chọn vai trò | Gửi mảng rỗng; backend vẫn bảo vệ quản trị viên hoạt động cuối cùng |
| Hồ sơ khách hàng: sửa | Không có trường tùy chọn trong form hiện tại | Họ tên, điện thoại, trạng thái bắt buộc |
| Phiếu nhập: tạo | Ghi chú | Ghi chú trống bỏ khỏi request; dòng hàng chỉ bắt buộc SKU/số lượng. Giá báo chỉ đọc, API chốt theo liên kết NCC–SKU; không gửi unitCost, giá báo 0 hợp lệ |
| Ghi nhận phiếu nhập/điều chỉnh kho | Ghi chú ghi nhận | Ghi chú trống bỏ khỏi request, gửi version và Idempotency-Key như trước |
| Phiếu điều chỉnh: tạo | Không có trường tùy chọn trong form hiện tại | Lý do, SKU và lượng chênh lệch khác 0 bắt buộc |
| Đơn hàng: ghi nhận thanh toán | Mã đối soát, ghi chú | Trống bỏ khỏi request; phương thức/số tiền bắt buộc, backend xác nhận quy tắc số tiền |
| Đơn hàng: lập hóa đơn | Ghi chú | Trống bỏ khỏi request; chỉ lập từ đơn hoàn tất |
| Hóa đơn: sửa ghi chú / phát hành | Ghi chú | Sửa gửi chuỗi rỗng để xóa; ghi chú phát hành trống bỏ khỏi request |
| Hủy đơn, đánh dấu thanh toán/hoàn tiền thất bại | Không có trường tùy chọn trong form hiện tại | Lý do bắt buộc; các thao tác xác nhận thu/hoàn không đòi thêm thông tin ngoài quy trình hiện có |
| Đăng nhập, quên/đặt lại/đổi mật khẩu, hồ sơ cá nhân | Không có trường tùy chọn trong form hiện tại | Đối chiếu các trường bắt buộc; không đổi quy tắc xác thực |
| Bộ lọc danh sách, báo cáo | Các tiêu chí lọc | API client đã bỏ tham số query trống; không biến lọc trống thành dữ liệu nghiệp vụ |

Đợt sửa trường tùy chọn không thay đổi hợp đồng. Đợt bỏ chức vụ/vị trí riêng cập nhật OpenAPI và API client để `position` tùy chọn deprecated cho client cũ; không đổi schema SQL. Chỉ các form có sai khác mới đổi cách gửi dữ liệu; các form còn lại được đối chiếu theo hợp đồng hiện tại. Kết quả kiểm thử và Docker ghi trong [verification.md](verification.md).
