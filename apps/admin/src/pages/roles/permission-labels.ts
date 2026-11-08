export const permissionGroups: Record<string,string> = {
  accounts:'Tài khoản', employees:'Nhân viên', roles:'Vai trò', permissions:'Danh mục quyền',
  customers:'Khách hàng', categories:'Loại sản phẩm', brands:'Thương hiệu', products:'Sản phẩm và biến thể',
  orders:'Đơn hàng', payments:'Thanh toán', refunds:'Hoàn tiền', promotions:'Khuyến mãi',
  invoices:'Hóa đơn', goodsReceipts:'Nhập hàng', inventory:'Tồn kho', inventoryAdjustments:'Điều chỉnh kho',
  suppliers:'Nhà cung cấp', reports:'Báo cáo', banners:'Banner', media:'Ảnh và tệp',
};
const actions: Record<string,string> = {
  read:'Xem', create:'Thêm mới', update:'Chỉnh sửa', delete:'Xóa', export:'Xuất tệp', post:'Ghi nhận',
  confirm:'Xác nhận', cancel:'Hủy', complete:'Hoàn tất', dispatch:'Chuyển sang đang giao', fail:'Đánh dấu thất bại',
  assignRoles:'Quản lý phân quyền', createAccount:'Cấp tài khoản nhân viên',
};
export function permissionLabel(code: string) {
  const [group,action] = code.split('.');
  return `${actions[action] ?? 'Thao tác'} · ${permissionGroups[group] ?? 'Chức năng hệ thống'}`;
}
export function readDependency(code: string) {
  const group = code.split('.')[0];
  return ['payments','refunds'].includes(group) ? 'orders.read' : group === 'media' ? undefined : `${group}.read`;
}
