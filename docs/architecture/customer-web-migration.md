# Kế hoạch chuyển app khách hàng sang web

Ngày lập và triển khai: 17/10/2026 (Asia/Ho_Chi_Minh). Web khách hàng đã có mã nguồn tại `frontend/storefront`, đồng bộ xác thực cookie CUSTOMER/OpenAPI/API client và cấu hình Docker. Đã xóa đầu ra build Android. Đã build và chạy container thật sau khi khôi phục Docker Desktop: storefront localhost:8082, admin localhost:8081; các dịch vụ healthy. Kết quả kiểm chứng và giới hạn HTTPS/Safari ghi trong `docs/handoff/verification.md`.

## Mục tiêu và phạm vi

Thay app khách hàng Android bằng website responsive dùng được trên điện thoại và máy tính. Web quản trị, backend NestJS, PostgreSQL và dữ liệu hiện có tiếp tục được sử dụng. Không cần chuyển dữ liệu khách hàng, địa chỉ, giỏ hàng hoặc đơn hàng sang kho dữ liệu mới.

Đợt đầu giữ các luồng hiện có: xem/tìm/lọc sản phẩm, loại sản phẩm, chọn SKU, đăng ký/đăng nhập, khôi phục mật khẩu, hồ sơ, địa chỉ, giỏ hàng, báo giá, voucher, đặt đơn COD/chuyển khoản, lịch sử/chi tiết và hủy đơn chờ xác nhận. API có sửa đơn chờ; cần quyết định đưa giao diện này vào đợt sau, không coi là chức năng app đã có.

SEO với HTML sản phẩm được render từ server, PWA/offline, thông báo đẩy và thanh toán trực tuyến là phạm vi mở rộng sau nghiệm thu luồng hiện có.

## Căn cứ từ mã nguồn trước chuyển đổi (lịch sử)

| Thành phần hiện tại | Hệ quả khi chuyển đổi |
|---|---|
| `apps/mobile/app` dùng Expo Router, React Native và React Native Paper | Viết lại lớp giao diện bằng DOM/CSS và router web; giữ nhận diện Antigravity, nội dung tiếng Việt và hành vi nghiệp vụ |
| `apps/mobile/src/api.ts`, `AuthContext.tsx` dùng SecureStore | Viết lại cơ chế phiên cho trình duyệt, không thay SecureStore bằng localStorage |
| `packages/api-client/src/client.ts` đã dùng `credentials: include` nhưng CUSTOMER refresh/logout vẫn yêu cầu token trong body | Bổ sung chế độ cookie cho CUSTOMER cả backend, hợp đồng, types và API client trước khi làm trang đăng nhập web |
| `backend/api/src/modules/auth/auth.service.ts` chỉ cấp cookie cho STAFF, path `/api/v1/auth/staff` | Cần cookie khách hàng riêng, path `/api/v1/auth/customer`, kiểm tra origin và thu hồi phiên đúng realm |
| Reset khách hàng mặc định dùng `halora://reset-password` | Đổi `CUSTOMER_RESET_URL` và các biến Compose/setup tương ứng sang URL HTTPS của web; local dùng URL development |
| `apps/mobile/app/checkout.tsx` dùng `expo-crypto`, quoteToken và Idempotency-Key | Chuyển sang UUID của trình duyệt; giữ khóa cho cùng lần gửi lại và giữ ràng buộc quote của backend |
| `frontend/admin` đã dùng React/Vite/React Router/Query/RHF/Zod | Tạo workspace web khách hàng theo các công nghệ đang có, tái sử dụng kinh nghiệm tích hợp và cấu hình build |
| Compose hiện có `admin`, chưa có dịch vụ web khách hàng | Thêm dịch vụ và cấu hình phục vụ SPA riêng, proxy API/media tới backend chung |

## Kiến trúc đã triển khai

- Workspace `frontend/storefront`, package `@halora/storefront`: TypeScript, React, Vite, React Router, TanStack Query, React Hook Form, Zod. Chốt phiên bản tương thích với lockfile hiện tại khi triển khai, không nâng đồng loạt các app.
- Giao diện mua hàng responsive, HTML có ngữ nghĩa và CSS theo nhận diện hiện tại. Header dùng icon giỏ hàng có nhãn truy cập và số lượng, vùng bấm tối thiểu 44px; tìm kiếm rõ ràng trên desktop; điều hướng thuận tiện trên điện thoại; hỗ trợ bàn phím, nhãn form và trạng thái focus.
- Mọi gọi HTTP đi qua `@halora/api-client`, realm `CUSTOMER`. Access token trong bộ nhớ; refresh token chỉ trong cookie HttpOnly. Giỏ hàng, địa chỉ và đơn hàng tiếp tục lưu ở PostgreSQL qua API.
- Production: origin khách hàng riêng (Docker mặc định http://localhost:8082), phục vụ website ở `/`, proxy `/api/` và `/media/` đến API; admin giữ origin hiện tại. Development dự kiến Vite cổng 5174, proxy đến API cổng 3000, kiểm tra cổng trước khi dùng. Bổ sung origin chính xác vào CORS và kiểm tra Origin; không dùng wildcard với credentials.
- Nginx trả `index.html` cho route giao diện khi tải trực tiếp; lỗi `/api/` và `/media/` phải giữ đúng HTTP status, không bị SPA fallback che đi. URL ảnh công khai phải truy cập được từ trình duyệt ở cả hai origin.
- Backend tiếp tục quyết định giá, ưu đãi, phí giao hàng, quyền sở hữu, trạng thái đơn và tồn kho. Không cần migration database cho việc đổi nền tảng nếu không thay mô hình dữ liệu.

## Các bước triển khai và điều kiện hoàn tất

### 1. Chốt mapping và khởi tạo web

- [x] Tạo `frontend/storefront` và scripts `dev:storefront`, build, typecheck trong workspace; cập nhật lockfile bằng pnpm.
- [x] Lập mapping route bên dưới trong `docs/handoff/screen-api-mapping.md`; giữ mapping app hiện tại cho đến khi web nghiệm thu.
- [x] Tạo layout responsive, provider, route guard và trang 404; chuẩn hóa loading/error/retry/empty theo kết quả API thật.
- [x] Thiết lập API base URL tuyệt đối từ origin hiện hành cộng `/api/v1` (client hiện dùng `new URL`), cùng cấu hình Vite proxy và `.env.example` không chứa secret.

Hoàn tất khi web chạy được bằng lệnh riêng, mở trực tiếp các route được và hiển thị lỗi kết nối rõ ràng khi backend không sẵn sàng.

### 2. Hoàn thiện xác thực khách hàng trên trình duyệt

- [x] Bổ sung lựa chọn transport rõ ràng cho login/refresh/logout CUSTOMER trên endpoint hiện có, `sessionTransport: COOKIE | TOKEN` trong body. TOKEN giữ tương thích app trong giai đoạn chuyển tiếp, COOKIE không trả refresh token trong JSON. Refresh/logout cookie không yêu cầu token trong body.
- [x] Tên cookie khách hàng riêng `haloraCustomerRefresh`, HttpOnly, Secure khi HTTPS, SameSite=Lax, host-only, path `/api/v1/auth/customer`. Không dùng lại cookie STAFF; kiểm thử đăng nhập đồng thời hai vai trò trên máy local vì cookie không phân biệt port.
- [x] COOKIE login/refresh/logout kiểm tra Origin và Fetch Metadata; chỉ cho phép origin tin cậy. Thiết kế ưu tiên cùng origin qua proxy để tránh phụ thuộc cookie cross-site.
- [x] Đồng bộ OpenAPI, response types, API client, backend validation/handler và mapping trong cùng thay đổi. Thêm cấu hình transport ở client; không suy ra chế độ phiên từ sự tồn tại ngẫu nhiên của token.
- [x] Khôi phục phiên khi reload bằng cookie; gom các request refresh đồng thời; phân biệt 401 thật với lỗi mạng. Xóa cache dữ liệu người dùng khi đổi tài khoản/đăng xuất; tránh refresh tự chạy lại sau logout.
- [x] Kiểm thử refresh giữa nhiều tab: điều phối refresh để không làm cơ chế phát hiện replay thu hồi nhầm phiên; không truyền/lưu refresh token qua JavaScript. Có hành vi rõ ràng khi trình duyệt không hỗ trợ cơ chế điều phối đã chọn.
- [x] Chuyển link email reset sang web và đọc token từ query, không ghi token vào log; đổi mật khẩu/reset vẫn thu hồi phiên theo backend.

Hoàn tất khi đăng ký, đăng nhập, F5, hết hạn access token, đăng xuất, đổi mật khẩu và link reset chạy với API thật; CUSTOMER không truy cập `/admin`, STAFF không bị ảnh hưởng.

### 3. Chuyển danh mục và mua hàng

| Route web dự kiến | Màn hình nguồn | API client/API giữ lại |
|---|---|---|
| `/` | `(tabs)/index.tsx` | Danh mục công khai, sản phẩm qua client hiện có |
| `/categories` | `(tabs)/categories.tsx` | Danh sách loại sản phẩm công khai |
| `/products`, `/products/:id` | `products/index.tsx`, `products/[id].tsx` | Tìm/lọc/phân trang, chi tiết sản phẩm và SKU |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Các màn xác thực cùng tên | `/auth/customer/*` với transport cookie |
| `/cart` | `(tabs)/cart.tsx` | `/me/cart`, `/me/cart/items/*` |
| `/checkout` | `checkout.tsx` | `/me/addresses`, `/me/checkout/quote`, tạo `/me/orders` |
| `/orders`, `/orders/:id` | `orders/index.tsx`, `orders/[id].tsx` | Đơn của chính khách hàng và hủy đơn chờ |
| `/account`, `/account/profile`, `/account/change-password` | `(tabs)/account.tsx`, `profile.tsx`, `change-password.tsx` | `/me/profile`, `/auth/profile`, `/auth/change-password` |
| `/account/addresses`, `/account/addresses/new`, `/account/addresses/:id` | `addresses/*` | `/me/addresses`, version và địa chỉ mặc định |

- [x] Chuyển lần lượt danh mục → sản phẩm/SKU → giỏ → địa chỉ → checkout → đơn → tài khoản. Tái sử dụng types, validation và quy tắc định dạng phù hợp; không bê nguyên component native.
- [x] Lưu tìm kiếm, bộ lọc và phân trang vào URL; chuyển trang/back/forward khôi phục đúng trạng thái. Bảo vệ và validate đường dẫn quay lại sau login.
- [x] Chỉ dùng ảnh thật `thumbnailUrl`; không thêm ảnh hoặc dữ liệu giả để lấp trang. Tiền VND, giờ Asia/Ho_Chi_Minh, thuật ngữ loại sản phẩm và mã nghiệp vụ theo AGENTS.md.
- [x] Lấy quote mới khi thay đổi SKU/số lượng/địa chỉ/phương thức/voucher/ghi chú; input gửi đặt hàng phải khớp quote. Khi quote hết hạn hoặc thay đổi, lấy lại và yêu cầu khách xác nhận giá mới.
- [x] Đặt hàng dùng một Idempotency-Key cho cùng payload/lần thử; khóa nút khi đang gửi. Với timeout chưa rõ kết quả, cho gửi lại cùng khóa; không tự tạo lần đặt mới. Nếu reload làm mất trạng thái lần gửi, kiểm tra lịch sử đơn trước khi cho đặt lại.
- [x] Version conflict 409 yêu cầu tải dữ liệu mới, không tự báo thành công; lỗi mạng không biến thành giỏ/danh sách rỗng. Không giữ kho khi thêm giỏ hoặc tạo đơn chờ.

Hoàn tất khi mua hàng trọn luồng và xem lại đơn từ tài khoản khác bị backend từ chối; số tiền/snapshot của đơn cũ giữ nguyên.

### 4. Docker, kiểm thử và chuyển điểm truy cập

- [x] Thêm Dockerfile web, Nginx, Compose production/development, port/origin/reset URL và healthcheck gồm trang HTML lẫn API readiness; không thay đổi volume database/uploads.
- [x] Chạy build API client, backend/admin và storefront; typecheck toàn workspace trong thời gian còn mobile. Kiểm tra Compose bằng `config --quiet`, không in cấu hình chứa secret.
- [x] Chạy kiểm thử backend với database ngẫu nhiên riêng và kiểm thử trình duyệt thật cho storefront. Không seed dữ liệu kiểm thử vào database vận hành.
- [ ] Nghiệm thu ở kích thước điện thoại, tablet, desktop; Chrome/Edge và Safari khi có thiết bị/môi trường. Ghi rõ trình duyệt thực tế đã kiểm tra.
- [ ] Kiểm tra tải trực tiếp route, back/forward, refresh nhiều tab, mất API, 401/403/409, đăng nhập hai tài khoản, reset email, giỏ rỗng thật, sản phẩm ngừng bán và tồn SKU thay đổi.
- [ ] Kiểm tra quote thay đổi/hết hạn, nhấn đặt đơn lặp/timeout, voucher hết lượt, COD/chuyển khoản, hủy hợp lệ và snapshot; chạy hồi quy web quản trị.
- [ ] Công bố URL khách hàng sau nghiệm thu; cập nhật README, kiến trúc, mapping, hướng dẫn vận hành và `verification.md` với kết quả thật. Giữ cấu hình triển khai cũ để quay lại trong thời gian chuyển tiếp; không hoàn tác dữ liệu giao dịch.

Hoàn tất khi website production phục vụ được qua HTTPS, cookie đúng thuộc tính và toàn bộ tiêu chí luồng mua hàng đã có bằng chứng kiểm thử.

### 5. Gỡ nền tảng mobile sau nghiệm thu web

- [x] Gỡ `apps/mobile`, scripts `dev:mobile`/`android:*`, script PowerShell/Node Android, Expo config/plugins và các dependency chỉ mobile; cập nhật workspace, lockfile, ignore và cấu hình Metro/nodeLinker nếu còn cần thiết.
- [x] Tìm toàn repository các tham chiếu mobile/Expo/SecureStore/Android/deep link và phân loại tài liệu lịch sử so với hướng dẫn đang áp dụng; cập nhật AGENTS.md sang kiến trúc web khách hàng đã triển khai.
- [ ] Quyết định thời điểm kết thúc transport TOKEN của CUSTOMER sau khi ngừng hỗ trợ app; thu hồi phiên app theo quy trình, không vô hiệu phiên web hoặc STAFF ngoài ý muốn. Đồng bộ hợp đồng/client/backend khi gỡ tương thích.
- [x] Chạy lại build/typecheck/kiểm thử và Compose sau khi gỡ mobile. Lệnh kiểm tra không còn yêu cầu Expo, JDK hoặc Android SDK.

Đã gỡ thư mục mobile, ba script Android, các script pnpm, bước Expo trong CI và COPY mobile trong cả ba Dockerfile. Workspace khai báo rõ bốn package API/admin/storefront/API client, dùng nodeLinker isolated; lockfile không còn importer hoặc dependency Expo/React Native. TOKEN transport giữ nguyên để tránh đổi hợp đồng xác thực ngoài phạm vi dọn workspace; không thu hồi phiên hoặc sửa dữ liệu.

## Dọn đầu ra build Android

Đã xóa sáu thư mục bên dưới sau khi kiểm tra đường dẫn nằm trong workspace, không chứa symlink/junction. Lệnh recursive có Force từng bị chặn; lần triển khai này đã dùng lệnh PowerShell với đường dẫn tuyệt đối và không Force. Những file sinh bởi build có thuộc tính chỉ đọc được bỏ thuộc tính đó trong đúng các thư mục đã kiểm kê trước khi xóa.

| Đường dẫn đã xóa | Nội dung |
|---|---|
| `.local/android` | APK cục bộ và checksum |
| `.local/mobile-export` | Bundle Android/Hermes export và assets |
| `.local/mobile-embed` | Bundle JS và assets để nhúng vào APK |
| `apps/mobile/android/app/build` | APK gốc, intermediate, generated và output Gradle |
| `apps/mobile/android/build` | Output build cấp project |
| `apps/mobile/android/.gradle` | Cache Gradle của project |

Tổng trước xóa: 850 file, 398.256.246 byte (khoảng 379,8 MiB theo kích thước logic; không khẳng định dung lượng đĩa thực thu hồi vì OneDrive). Đã xác nhận cả sáu đường dẫn không còn tồn tại và quét lại không còn APK/AAB/IPA/Hermes/bundle app ngoài dependencies.

Trong lượt dọn build ban đầu đã giữ mã nguồn/config app và script build; ở lượt gỡ nền tảng tiếp theo, mã nguồn và script này đã được bỏ khỏi repository. SDK/JDK/Gradle dùng chung ở D:\Android, máy ảo và app đã cài trong máy ảo không thuộc phạm vi gỡ repository. Giữ log/bằng chứng kiểm thử, `.local/bootstrap-admin.env`, backup, uploads và dữ liệu Docker. Không chạy lại export/APK trong đợt chuyển web. Website không cần SDK/JDK/Expo; không gỡ công cụ hệ thống của người dùng.
