# Phân quyền theo tài khoản — 05/11/2026

## Sử dụng

Chỉ ADMIN mở mục Phân quyền. Danh sách chỉ gồm STAFF, lọc trạng thái/vai trò và tìm username/email tại backend trước phân trang. Bấm bất kỳ ô nào trong dòng tài khoản (mã/tên đăng nhập, email, trạng thái hoặc vai trò) để xem nhân viên liên kết và soạn vai trò/quyền riêng. Có thể focus dòng rồi nhấn Enter/Space; dòng đang chọn được đánh dấu. Màn hẹp có nút Danh sách tài khoản, giữ bộ lọc/trang. Hồ sơ nhân viên và mục Tài khoản mở `/roles?accountId=<UUID>`; giao diện hiển thị TK/NV và tên, không hiển thị UUID.

Vai trò là bộ quyền cố định. Kế thừa không lưu override; Cho phép lưu ALLOW; Chặn lưu DENY. Quyền hiệu lực = hợp quyền vai trò cộng ALLOW trừ DENY. Chặn luôn thắng nhiều vai trò. Đổi vai trò giữ override; khôi phục kế thừa chỉ xóa bản soạn override. Thiếu quyền xem liên quan có cảnh báo, không tự cấp thêm. ADMIN luôn toàn quyền, khóa chỉnh quyền riêng và xóa override khi lưu ADMIN. Ba quyền employees.assignRoles, employees.createAccount, accounts.update chỉ dành cho ADMIN và backend từ chối override.

Lưu gửi toàn cấu hình cùng version tài khoản, không có optimistic success. Lỗi mạng giữ bản soạn. Version conflict khóa Lưu; tải dữ liệu để đối chiếu vai trò/quyền riêng, sau đó chủ động chọn dùng cấu hình mới hoặc giữ bản soạn trên version mới. Rời trang/đổi tài khoản khi có bản soạn phải xác nhận bỏ thay đổi. Thay đổi thật thu hồi phiên của tài khoản đích; tự đổi quyền chuyển về đăng nhập. Lưu không đổi không tăng version, ghi audit hoặc thu hồi phiên.

## Hợp đồng và tương thích

- `GET /api/v1/admin/accounts/{id}/access` và `PUT` cùng đường dẫn, ADMIN only.
- PUT nhận `{ roleIds: UUID[], permissionOverrides: [{ permissionId, effect: 'ALLOW'|'DENY' }], version }`. Mỗi permissionId xuất hiện tối đa một lần, phải thuộc danh mục hiện có. Không nhận CUSTOMER hay quyền ADMIN riêng.
- Trả `{ data: { account, employee, roles, permissionOverrides, inheritedPermissionIds, effectivePermissionIds, restrictedPermissionIds, version } }`. `roles` là các vai trò đang gán; toàn bộ danh mục lấy từ GET /admin/roles và /admin/permissions.
- GET /admin/accounts nhận thêm roleId. Hai endpoint PUT roles cũ giữ nguyên payload/response/version entity, giữ override trừ khi cấp ADMIN. POST /admin/employees/{id}/account nhận thêm roleIds tùy chọn; tạo xong mở màn phân quyền.
- Principal và mọi API dùng chung bộ tính quyền backend. Quyền riêng không vượt quyền sở hữu dữ liệu, realm hoặc guard nghiệp vụ. Không có endpoint tạo/sửa vai trò hay sửa role_permissions.

## Chuyển đổi database hiện hữu

Không chạy db:export-schema: file chính thức đang chứa bản chụp dữ liệu thật. Không áp lại schema lên database nguồn. Lệnh chuyển đổi chỉ đọc khối DDL đánh dấu trong schema.sql để tạo bảng override trống; không thêm seed hay đổi tài khoản, mật khẩu, vai trò hoặc bộ đếm.

1. Sao lưu bằng `pnpm db:backup:docker`; giữ file trong `.local/backups`, không commit. Chuẩn bị image API/admin mới trước khi chuyển đổi.
2. Tạm dừng API/admin trong cửa sổ triển khai. Chạy lệnh chuyển đổi riêng trên đúng database bằng `pnpm db:upgrade-account-access` với cấu hình kết nối cục bộ, hoặc image API mới qua Compose `run --rm --no-deps api node backend/api/dist/scripts/upgrade-account-access.js` và cùng overlay/environment đang dùng.
3. Mặc định chỉ chấp nhận checksum của schema trước khi thêm khối account overrides. Nếu database được cài từ baseline cũ khác, đối chiếu cấu trúc trước rồi truyền `--from-baseline <SHA-256-đã-đối-chiếu>`. Không dùng cờ này để bỏ qua việc kiểm tra khác biệt. Baseline lạ hoặc bảng đã có nhưng marker chưa khớp sẽ bị từ chối, rollback toàn bộ.
4. Lệnh khóa schema và cập nhật marker trong cùng transaction. Chạy lại trên baseline mới không thay đổi dữ liệu. db:init vẫn từ chối baseline khác; không tự chuyển đổi trong khởi động.
5. Khởi động API mới rồi admin mới, kiểm tra health/readiness, danh sách tài khoản và GET access. Ban đầu không có override nên quyền hiện hữu giữ nguyên. Không chỉnh phân quyền thật chỉ để thử giao diện.

Nếu cần quay về ứng dụng cũ sau khi đã sử dụng override, phải dừng và đánh giá quyền hiệu lực trước: backend cũ không hiểu DENY. Không tự xóa bảng, bỏ override hoặc phục hồi đè database nguồn. Trường hợp chuyển đổi lỗi tự rollback; giữ bản sao lưu để người vận hành xử lý theo quy trình restore riêng.

## Kiểm chứng

`pnpm --filter @halora/api run test:access` dùng TEST_DATABASE_URL của PostgreSQL 18 có CREATEDB. Mọi dữ liệu trong database `halora_test_<UUID>` và được drop trong finally. `HALORA_BROWSER_TEST=true` bật trình duyệt thật; Windows dùng Edge đã cài. Suite kiểm tra chuyển đổi/dữ liệu, API hiệu lực, legacy, phiên/version/no-op, ADMIN/CUSTOMER, cạnh tranh ADMIN cuối, bản soạn/409, bố cục và cấp tài khoản. Kết quả thực chạy và trạng thái Docker ghi tại verification.md.
