# Form voucher một mã — 20/10/2026

Form tại `/promotions` giữ theme Ant Design hiện tại, chia bốn nhóm, hai cột desktop/một cột mobile. Nội dung modal có một vùng cuộn; footer Hủy/Tạo/Lưu nằm ngoài vùng cuộn. Không dùng CSS để che các trường dư.

| Nhóm | Trường giữ lại |
|---|---|
| Thông tin chương trình | Loại, tên, mã Voucher và nút tạo mã tự động |
| Thiết lập giảm | Cách giảm, một giá trị giảm đổi đơn vị, trần chỉ cho %, đơn hàng tối thiểu |
| Giới hạn sử dụng | Một tổng lượt tối đa, lượt mỗi khách |
| Thời gian/trạng thái | Khoảng bắt đầu–kết thúc, DRAFT/ACTIVE/PAUSED |

Đã bỏ mô tả, trạng thái voucher riêng và tổng lượt chương trình khỏi form một mã. Form không còn state `discountPercent`/`discountAmount` riêng: dùng một `discountValue`. Chuyển sang fixed gỡ field trần khỏi form và state bằng `preserve=false`; payload không gửi trần. Không thêm chọn sản phẩm/khách hàng/loại sản phẩm hay thiết lập kết hợp.

Mã phải có trước khi lưu, tự đặt như BEAUTY01, SALE10, WELCOME, SALE-10 hoặc BEAUTY_20; không bắt buộc tiền tố hay hậu tố số. Mã có 1–255 ký tự, bỏ khoảng trắng đầu/cuối, chuẩn hóa hoa, không đổi sau khi cấp và unique không phân biệt hoa/thường. Nút tạo mã vẫn gọi backend cấp VC01, VC02… trước; không tạo voucher rỗng hay sinh mã giả tại frontend. Mã tự đặt không làm tăng bộ đếm VC, trừ mã đúng dạng VC kèm số trong giới hạn bigint. Cấp số có thể để lại khoảng trống khi hủy form. Chỉ unique index quyết định cuối cùng khi có cạnh tranh tạo mã thủ công.

Giá trị giảm phải dương: % tối đa 100 với hai chữ số thập phân, fixed là số nguyên VND tối đa 18 chữ số. Trần % trống là null; 0 vẫn là trần 0, khác null. Đơn tối thiểu trống về 0, tổng lượt trống về null; mỗi khách nguyên dương, mặc định 1. Kết thúc phải sau bắt đầu. Hiệu lực bắt đầu/hết hạn được tính từ thời gian, không cần trạng thái nhập thêm. ENDED cũ chỉ xem.

## API và tính nguyên tử

| Thao tác | API |
|---|---|
| Cấp mã trước khi lưu | POST `/api/v1/admin/promotions/voucher-code` → `{code}` |
| Tạo một chương trình/mã | POST `/api/v1/admin/promotions/voucher-programs` |
| Sửa nguyên tử | PUT `/api/v1/admin/promotions/{id}/voucher-program`, có `version` và `voucherVersion` khi đã có mã |
| Tải để sửa | GET `/admin/promotions/{id}` và danh sách đầy đủ trang GET `/admin/promotions/{id}/vouchers` hiện hữu |

Input mới gồm name/code/discountType/discountValue/minOrderAmount/maxDiscountAmount (chỉ %)/maxUses/perCustomerLimit/startsAt/endsAt/status. Không nhận type, description hoặc trạng thái/giới hạn chương trình thứ hai. Response gồm promotion và voucher đã lưu. Quyền create/update hiện có được giữ; thêm mã vào chương trình rỗng cần cả quyền tạo. Version lỗi trả 409, không lưu một phần.

Metadata và voucher được cập nhật trong cùng transaction. Mã trùng bị chặn, kể cả cạnh tranh; lỗi cấu hình/lượt dùng làm rollback cả metadata, trạng thái, audit và version. Mỗi chương trình voucher mới chỉ có một cap ở `vouchers.max_uses`; `promotions.max_uses=null`. Trạng thái quản lý là chương trình; mã được lưu ACTIVE để tương thích API/schema cũ.

## Dữ liệu cũ và phụ thuộc

- Đợt tối giản form không đổi schema. Yêu cầu mã tự đặt sau đó cập nhật check độ dài và trigger bộ đếm trong `database/schema.sql`; dùng lệnh chuyển đổi riêng bên dưới cho database đã cài. Không xóa cột hoặc cập nhật hàng loạt dữ liệu.
- Khi sửa một mã cũ, đọc giới hạn hiệu lực là min hai giới hạn khác null; lần lưu chuyển về một cap. Null và 0 được phân biệt.
- Mã INACTIVE dưới chương trình ACTIVE được trình bày thành PAUSED trước khi lưu; không vô tình kích hoạt mã khi chỉ đổi tên. Mô tả cũ được giữ trong database/response.
- Fixed có trần cũ được đọc thành số tiền giảm hiệu lực min(amount, cap), sau đó lưu fixed không trần; không tăng quyền lợi khi gỡ field.
- Schema/API cũ cho phép nhiều mã trong một chương trình. Các cap/trạng thái có phạm vi khác nhau trong trường hợp này nên giữ editor và API cũ, kèm thông báo giải thích. Endpoint nguyên tử từ chối gộp chương trình nhiều mã. Kiểm tra chỉ đọc đầu phiên chưa có chương trình voucher trong database ứng dụng.
- API cũ vẫn đọc/lưu các giá trị 0 hợp lệ theo hợp đồng cũ. Form mới yêu cầu giảm dương và lượt mỗi khách dương; cấu hình cũ không bị thay đổi khi chưa lưu.
- Chương trình voucher ACTIVE phải tạm dừng trước khi xóa; mã ACTIVE trong chương trình ACTIVE cũng không được xóa. Mọi cấu hình từng dùng/liên kết đơn bị sổ `promotion_usage` và khóa ngoại bảo vệ kể cả sau hủy/sửa bỏ ưu đãi. Snapshot đơn cũ không bị ghi lại.

Khách chỉ áp dụng khi nhập/chọn mã. Backend tiếp tục kiểm tra trạng thái, thời gian, tiền tối thiểu, HELD+USED toàn mã và từng khách trong giỏ/checkout/đặt hàng. Khóa và Idempotency-Key giữ chống vượt lượt. HELD khi đặt, USED khi xác nhận, RELEASED khi hủy hợp lệ. Kết hợp PRODUCT → ORDER → một voucher theo chính sách chung; không giảm phí giao hàng. API tính tiền, frontend chỉ hiển thị.

## Tệp chính

- Frontend: `PromotionsPage.tsx`, `VoucherProgramFields.tsx`, `PromotionEditor.css` trong `frontend/admin/src/pages/promotions`.
- Backend: `backend/api/src/modules/promotions/promotions.service.ts`; bộ tính giá/lượt dùng hiện hữu không được viết lại.
- Hợp đồng/client: `docs/api/openapi.yaml`, `packages/api-client/src/types.ts`, `client.ts`.
- Kiểm thử: `backend/api/test/promotion-checkout.test.ts`, `integration.test.ts`.

Kết quả kiểm chứng và trạng thái Docker được ghi trong `docs/handoff/verification.md`.

## Database đã cài

`pnpm db:upgrade-voucher-codes` chuyển riêng check định dạng sang độ dài 1–255 và thay hàm theo dõi bộ đếm trong một transaction; giữ mọi hàng, mã, version và snapshot. Lệnh kiểm tra SHA-256 baseline, check cũ và thân hàm cũ trước khi sửa, cập nhật marker về hash nguồn mới rồi có thể chạy lại an toàn. Không gọi tự động khi khởi động. Database mới chỉ cần `pnpm db:init`.

Với Docker, build image API mới rồi chạy `docker compose run --rm --no-deps api node backend/api/dist/scripts/upgrade-voucher-codes.js`. Nếu baseline được lưu trước lần xuất lại schema và khác hash nguồn cũ, cần đối chiếu đầy đủ cấu trúc/roles/quyền với nguồn trước khi truyền `--from-baseline <SHA-256 đã kiểm tra>`; không tự chấp nhận baseline lạ. Sau đó khởi động lại API/admin bằng image mới. Không reset database, bootstrap, xóa volume hay chạy lại toàn bộ SQL trên dữ liệu đang dùng.
