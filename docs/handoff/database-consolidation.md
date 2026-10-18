# Gộp một file SQL và dọn dữ liệu Docker — 18/10/2026

## Phạm vi hoàn tất

Theo yêu cầu trực tiếp của người dùng, chỉ giữ `database/schema.sql` cho nguồn SQL của dự án. File lấy cấu trúc từ database Docker đang dùng: bảng, view, domain, hàm, trigger, khóa ngoại, ràng buộc và chỉ mục. Chỉ có dữ liệu hệ thống roles/permissions/role_permissions, bộ đếm mã bằng 0 và một baseline schema; không có tài khoản, mật khẩu hay dữ liệu nghiệp vụ.

Đã xóa 10 SQL migration, seed SQL và SQL dọn khuyến mãi cục bộ; bỏ node-pg-migrate, service/lệnh/công cụ seed. Hai suite phục vụ seed và chuyển đổi migration cũ được thay bằng kiểm thử bộ cài schema mới. SQL trong các thư viện node_modules không thuộc mã nguồn do dự án tạo, không bị xóa.

`pnpm db:init` và bí danh `pnpm db:migrate` gọi cùng bộ khởi tạo. Transaction và khóa advisory bảo vệ khởi tạo đồng thời; pgmigrations giữ một dòng schema.sql:<SHA-256>. Chạy lại cùng nguồn giữ nguyên dữ liệu. Database có nguồn khác hoặc không trống bị từ chối, không tự reset. Import trực tiếp dùng psql --single-transaction --set ON_ERROR_STOP=1 --file database/schema.sql. Khi nâng cấp database có dữ liệu, phải lập quy trình chuyển đổi riêng; không còn chuỗi migration cũ.

## Dữ liệu Docker

Đã đối chiếu mount và nhãn Compose để chỉ xóa halora_postgres_data và halora_uploads thuộc project halora; thay container Mailpit để dọn email. Không thao tác các project Docker khác. Trước khi xóa, đã dừng API/web và tạo backup cuối tại `.local/backups/halora-2026-10-18T09-14-04.996Z-60c61e97.dump`. Backup trước đó `.local/backups/halora-2026-10-18T09-06-39.860Z-0a4f606b.dump` đã restore thử thành công vào database riêng rồi xóa database thử. Ảnh trước dọn lưu tại `.local/backups/halora-uploads-2026-10-18-before-cleanup.tar.gz`. Các file backup ngoài Docker bị Git/Docker build context bỏ qua.

Đã khởi tạo lại bằng image API mới và SQL duy nhất. Kiểm tra 40 bảng nghiệp vụ/hỗ trợ đều 0 dòng, gồm accounts, employees, customers, media, sản phẩm, giỏ/đơn, tài chính, kho, khuyến mãi, banner và audit. 5 vai trò hệ thống còn nguyên; counter đều 0, baseline 1 dòng, uploads 0 file, Mailpit 0 email. Chạy lại bộ cài trong container vẫn giữ trạng thái này. Không bootstrap hoặc nạp lại dữ liệu.

Admin/API/db/storefront/Mailpit đều healthy; migrate Exited (0). Readiness qua cổng 8081 và 8082 đều HTTP 200. Trong source và /app/database của API đều chỉ có schema.sql. Muốn đăng nhập lại, người vận hành kiểm tra `.local/bootstrap-admin.env` rồi chạy riêng `pnpm db:bootstrap:docker`.

## Kiểm chứng và giới hạn

- Build API và image API, typecheck toàn workspace, kiểm tra Compose và git diff --check đạt.
- 4/4 kiểm thử bộ cài đạt: schema rỗng, counter 0, chạy lặp/đồng thời, nhận import SQL trực tiếp, từ chối nguồn đổi/database có dữ liệu, rollback lỗi.
- db:verify-schema đạt: so sánh direct import với bộ cài, bảng/view/sequence, cột, khóa, chỉ mục, trigger/hàm, quyền hệ thống và chạy lại không áp DDL. Database/container/volume kiểm thử đã dọn.
- Bộ test toàn hệ thống: 5 suite, 41/42 test đạt; integration, schema-installation, customer-cookie và money đạt. Một test browser mua hàng trong promotion-checkout lỗi 401 khi khôi phục phiên khách hàng sau điều hướng tải trang; lỗi gián đoạn này đã xuất hiện trước lần gộp SQL. Phần browser tạo/sửa voucher và báo giá đã đi qua, nhưng không tuyên bố toàn bộ bộ test đạt. Không thay mã xác thực hoặc che bỏ kiểm thử lỗi trong lần dọn dữ liệu.
- Việc xóa volume là thao tác một lần theo yêu cầu, không được đưa vào khởi động hoặc script sản phẩm. Không giữ công cụ reset một lần sau khi thực hiện.


### Tạo lại admin sau dọn — 18/10/2026

Theo yêu cầu bổ sung, đã tạo tài khoản STAFF có username admin, mã TK01, hồ sơ NV01 và vai trò ADMIN trên Docker. Mật khẩu đúng lựa chọn người dùng được băm Argon2id trong thao tác một lần; không đưa vào SQL, tài liệu hoặc mã nguồn, không đổi quy tắc validation mật khẩu chung. Đã đồng bộ thông tin vào .local/bootstrap-admin.env bị Git/Docker bỏ qua. Không nạp lại dữ liệu nghiệp vụ khác.

Kiểm tra HTTP thực tế qua cổng 8081: đăng nhập 200, principal có username admin/vai trò ADMIN, truy cập danh sách tài khoản quản trị 200. Đã đăng xuất phiên kiểm chứng. Đây là thao tác dữ liệu riêng, không thay source ứng dụng hoặc chạy lại build/toàn bộ test. Các ghi nhận database/tài khoản rỗng ở bước dọn phía trên là trạng thái trước khi tạo lại admin.
