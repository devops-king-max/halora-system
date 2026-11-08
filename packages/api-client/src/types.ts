/**
 * Official TypeScript definitions for Halora system.
 * Strictly aligned with docs/api/openapi.yaml contract.
 */

export type UUID = string;
export type Money = string; // Integer string in VND, e.g. "250000"
export type Percentage = string; // Decimal string, e.g. "10.00"
export type ISODateTime = string; // ISO 8601 string, e.g. "2026-10-15T14:30:00Z"

export type ActiveStatus = "ACTIVE" | "INACTIVE";

export type AccountRealm = "CUSTOMER" | "STAFF";

export type AccountStatus = "ACTIVE" | "LOCKED" | "INACTIVE";

export type OrderStatus =
  | "PENDING_CONFIRMATION"
  | "CONFIRMED"
  | "SHIPPING"
  | "COMPLETED"
  | "CANCELLED";

export type PaymentMethod = "COD" | "BANK_TRANSFER";

export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED";

export type RefundStatus = "PENDING" | "SUCCEEDED" | "FAILED";

export type DocumentStatus = "DRAFT" | "POSTED" | "CANCELLED";

export type PromotionStatus = "DRAFT" | "ACTIVE" | "PAUSED" | "ENDED";
export type PromotionType = "PRODUCT" | "ORDER" | "VOUCHER";

export type StockMovementType =
  | "RECEIPT"
  | "SALE"
  | "CANCELLATION"
  | "ADJUSTMENT";

export type DiscountScope = "PRODUCT" | "ORDER" | "VOUCHER";

export type DashboardMetricUnit = "VND" | "COUNT" | "QUANTITY";

export type DashboardColumnType =
  | "TEXT"
  | "MONEY"
  | "NUMBER"
  | "DATETIME"
  | "STATUS";

export type DashboardSourceType = "ORDER" | "INVOICE" | "GOODS_RECEIPT";

// ================= API ENVELOPES & COMMON =================
export interface ApiResponse<T> {
  data: T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiError {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
  requestId: string;
}

export interface ApiErrorResponse {
  error: ApiError;
}

export interface ListQuery {
  page?: number;
  limit?: number;
  search?: string;
  /** Business code / SKU sorting compares the prefix and numeric sequence before pagination. */
  sortBy?: string;
  sortOrder?: "asc" | "desc";
}

export interface EntityMetadata {
  id: UUID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  version: number;
}

export interface ActionInput {
  version: number;
  note?: string | null;
}

// ================= AUTHENTICATION & PRINCIPAL =================
export interface Principal {
  accountId: UUID;
  accountCode: string;
  realm: AccountRealm;
  username: string;
  email: string;
  displayName: string;
  customerId: UUID | null;
  employeeId: UUID | null;
  roles: string[];
  permissions: string[];
}

export interface StaffAuthResult {
  accessToken: string;
  expiresIn: number;
  principal: Principal;
}

export interface AccountProfile {
  accountId: UUID;
  realm: AccountRealm;
  username: string;
  fullName: string;
  email: string;
  phone: string;
  version: number;
}

export interface AccountProfileUpdateInput {
  fullName: string;
  email: string;
  phone: string;
  version: number;
}

export interface CustomerAuthResult extends StaffAuthResult {
  /** Only TOKEN transport returns a refresh token; COOKIE transport keeps it HttpOnly. */
  refreshToken?: string;
}

// ================= PRODUCT CATEGORIES =================
export interface Category extends EntityMetadata {
  code: string;
  name: string;
  description: string | null;
  status: ActiveStatus;
}

export interface CategoryInput {
  name: string;
  description: string | null;
  status: ActiveStatus;
}

// ================= BRANDS =================
export interface Brand extends EntityMetadata {
  thumbnailMediaId: UUID | null;
  thumbnailUrl: string | null;
  code: string;
  name: string;
  description: string | null;
  status: ActiveStatus;
}

export interface BrandInput {
  thumbnailMediaId?: UUID | null;
  name: string;
  description: string | null;
  status: ActiveStatus;
}

// ================= PRODUCTS & VARIANTS =================
export interface Product extends EntityMetadata {
  thumbnailMediaId: UUID | null;
  thumbnailUrl: string | null;
  code: string;
  name: string;
  slug: string;
  categoryId: UUID;
  brandId: UUID;
  description: string | null;
  ingredients: string | null;
  benefits: string | null;
  isFeatured: boolean;
  status: ActiveStatus;
}

export interface ProductInput {
  thumbnailMediaId?: UUID | null;
  name: string;
  slug: string;
  categoryId: UUID;
  brandId: UUID;
  description: string | null;
  ingredients: string | null;
  benefits: string | null;
  isFeatured: boolean;
  status: ActiveStatus;
}

/** List-only search/stock projection; includes inactive SKUs, matching server search. */
export interface AdminProductListItem extends Product {
  searchSkus: string[];
  variantSummary: {
    variantCount: number;
    stockQuantity: string;
    minPrice: Money | null;
    maxPrice: Money | null;
  };
}

/** Creates a single sellable SKU atomically when initialVariant is supplied. */
export interface ProductCreateInput extends ProductInput {
  initialVariant?: {
    salePrice: Money;
    referenceCostPrice?: Money | null;
    lowStockThreshold?: number;
  };
}

export interface ProductVariant extends EntityMetadata {
  productId: UUID;
  sku: string;
  name: string;
  color: string | null;
  volumeMl: number | null;
  weightGrams: number | null;
  salePrice: Money;
  referenceCostPrice: Money | null;
  stockQuantity: number;
  lowStockThreshold: number;
  status: ActiveStatus;
}

export interface VariantInput {
  sku?: string;
  name: string;
  color: string | null;
  volumeMl: number | null;
  weightGrams: number | null;
  salePrice: Money;
  referenceCostPrice: Money | null;
  lowStockThreshold: number;
  status: ActiveStatus;
}

export interface ProductImage extends EntityMetadata {
  productId: UUID;
  variantId: UUID | null;
  mediaId: UUID;
  url: string;
  altText: string | null;
  sortOrder: number;
}

export interface ProductImageInput {
  mediaId: UUID;
  variantId: UUID | null;
  altText: string | null;
  sortOrder: number;
}

export interface MediaAsset {
  id: UUID;
  url: string;
  mimeType: string;
  size: number;
  originalName: string;
}

// Public storefront views
export interface PublicProductVariant {
  discountedPrice: Money;
  productDiscountAmount: Money;
  lineTotal: Money;
  discountPercent: string;
  promotionName: string | null;
  id: UUID;
  productId: UUID;
  sku: string;
  name: string;
  color: string | null;
  volumeMl: number | null;
  weightGrams: number | null;
  salePrice: Money;
  stockQuantity: number;
  /** Maximum purchasable quantity after retaining the SKU low-stock threshold. */
  availableQuantity: number;
  status: ActiveStatus;
}

export interface PublicProductSummary {
  discountPercent: string;
  originalPriceFrom: Money | null;
  discountedPriceFrom: Money | null;
  /** Highest single-unit price after product promotions across active variants. */
  discountedPriceTo: Money | null;
  id: UUID;
  code: string;
  name: string;
  slug: string;
  categoryId: UUID;
  categoryName: string;
  brandId: UUID;
  brandName: string;
  thumbnailUrl: string | null;
  priceFrom: Money | null;
  isFeatured: boolean;
}

export interface PublicProductDetail extends PublicProductSummary {
  description: string | null;
  ingredients: string | null;
  benefits: string | null;
  variants: PublicProductVariant[];
  images: ProductImage[];
}

export interface PublicProductListItem extends PublicProductSummary {
  searchSkus: string[];
  filterVariants: PublicProductFilterVariant[];
}

export interface PublicProductFilterVariant {
  discountedPrice: Money;
  inStock: boolean;
}

export interface ProductFilterQuery extends ListQuery {
  categoryId?: UUID;
  brandId?: UUID;
  minPrice?: Money;
  maxPrice?: Money;
  isFeatured?: boolean;
  inStock?: boolean;
}

export type RecommendationReason = "CO_PURCHASE" | "CATEGORY" | "POPULAR";

export interface RecommendationItem extends PublicProductSummary {
  reason: RecommendationReason;
  score: number;
}

export interface RestockInsight {
  variantId: UUID;
  productId: UUID;
  sku: string;
  productName: string;
  variantName: string;
  stockQuantity: number;
  lowStockThreshold: number;
  unitsSold30: number;
  unitsSold90: number;
  averageDailySales30: number;
  averageDailySales90: number;
  daysOfCover: number | null;
  suggestedOrderQuantity: number;
  targetCoverDays: number;
  isLowStock: boolean;
  lastSupplierId: UUID | null;
  lastSupplierName: string | null;
  lastUnitCost: Money | null;
  quotedCostPrice: Money | null;
  lastReceivedAt: ISODateTime | null;
}

export interface RestockInsightQuery {
  targetCoverDays?: number;
  limit?: number;
}

// ================= AI ASSISTANT =================
export type AssistantRole = "user" | "assistant";

export interface AssistantChatMessage {
  role: AssistantRole;
  content: string;
}

export interface AssistantChatInput {
  messages: AssistantChatMessage[];
}

export interface AssistantProduct {
  id: UUID;
  code: string;
  name: string;
  thumbnailUrl: string | null;
  priceFrom: Money | null;
}

export interface AssistantChatResult {
  reply: string;
  products: AssistantProduct[];
}

// ================= CUSTOMERS & ADDRESSES =================
export interface Customer extends EntityMetadata {
  code: string;
  accountId: UUID;
  fullName: string;
  phone: string;
  email: string;
  status: ActiveStatus;
  accountStatus: AccountStatus;
}

export interface CustomerProfileUpdateInput {
  fullName: string;
  phone: string;
  version: number;
}

export interface CustomerAddress extends EntityMetadata {
  customerId: UUID;
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  provinceName: string;
  wardName: string;
  isDefault: boolean;
}

export interface CustomerAddressInput {
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  provinceName: string;
  wardName: string;
  isDefault: boolean;
}

export interface CustomerAddressUpdateInput extends CustomerAddressInput {
  version: number;
}

// ================= EMPLOYEES & ACCOUNTS & ROLES =================
export interface Employee extends EntityMetadata {
  code: string;
  accountId: UUID | null;
  fullName: string;
  phone: string;
  email: string;
  position: string;
  status: ActiveStatus;
  roleIds: UUID[];
}

export interface EmployeeInput {
  fullName: string;
  phone: string;
  email: string;
  /** @deprecated Use assigned roleIds for employee roles. */
  position?: string;
  status: ActiveStatus;
}

export interface EmployeeAccountInput {
  username: string;
  email: string;
  password: string;
  roleIds?: UUID[];
}

export interface EmployeeRoleAssignInput {
  /** At most one fixed role; staff accounts cannot combine permission sets. */
  /** At most one fixed role; staff accounts cannot combine permission sets. */
  roleIds: UUID[];
  version: number;
}

export interface Account extends EntityMetadata {
  code: string;
  roleIds: UUID[];
  realm: AccountRealm;
  username: string;
  email: string;
  status: AccountStatus;
  customerId: UUID | null;
  employeeId: UUID | null;
}

export interface AccountStatusUpdateInput {
  status: AccountStatus;
  version: number;
}

/** CUSTOMER can be provisioned by any active staff; STAFF requires ADMIN. */
export type CreateAccountInput = {
  username: string;
  email: string;
  password: string;
} & (
  | { realm: 'CUSTOMER'; fullName: string; phone: string; employeeId?: never; position?: never; roleIds?: never }
  | { realm: 'STAFF'; fullName: string; phone: string; position?: string; employeeId?: never; roleIds?: UUID[] }
  | { realm: 'STAFF'; employeeId: UUID; fullName?: never; phone?: never; position?: never; roleIds?: UUID[] }
);

export interface Role extends EntityMetadata {
  code: string;
  name: string;
  description: string;
  permissionIds: UUID[];
}

export interface AccountRoleAssignInput {
  /** At most one fixed role; staff accounts cannot combine permission sets. */
  /** At most one fixed role; staff accounts cannot combine permission sets. */
  roleIds: UUID[];
  version: number;
}

export interface AccountPermissionOverride {
  permissionId: UUID;
  effect: 'ALLOW' | 'DENY';
}

export interface AccountAccessInput {
  roleIds: UUID[];
  permissionOverrides: AccountPermissionOverride[];
  version: number;
}

export interface AccountAccess {
  account: Account;
  employee: Employee;
  roles: Role[];
  permissionOverrides: AccountPermissionOverride[];
  inheritedPermissionIds: UUID[];
  effectivePermissionIds: UUID[];
  restrictedPermissionIds: UUID[];
  version: number;
}

export interface Permission {
  id: UUID;
  code: string;
  name: string;
  description: string;
}

// ================= CART, CHECKOUT & QUOTE =================
export interface CartItem {
  id: UUID;
  productId: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  thumbnailUrl: string | null;
  quantity: number;
  unitPrice: Money;
  lineSubtotal: Money;
  stockQuantity: number;
  /** Maximum purchasable quantity after retaining the SKU low-stock threshold. */
  availableQuantity: number;
  isAvailable: boolean;
}

export interface Cart {
  id: UUID;
  version: number;
  items: CartItem[];
  totalQuantity: number;
  subtotalAmount: Money;
}

export interface CheckoutItemInput {
  variantId: UUID;
  quantity: number;
}

export interface CheckoutInput {
  items: CheckoutItemInput[];
  addressId: UUID;
  paymentMethod: PaymentMethod;
  voucherCode?: string;
  note?: string;
}

export interface CheckoutQuoteInput extends CheckoutInput {
  orderId?: UUID;
}

export interface OrderAmounts {
  subtotalAmount: Money;
  productDiscountAmount: Money;
  orderDiscountAmount: Money;
  voucherDiscountAmount: Money;
  shippingFee: Money;
  totalAmount: Money;
}

export interface QuotedOrderItem {
  productId: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  thumbnailUrl: string | null;
  quantity: number;
  unitPrice: Money;
  lineSubtotal: Money;
  productDiscountAmount: Money;
  lineTotal: Money;
  productPromotionRuleId: UUID | null;
}

export interface AppliedDiscount {
  scope: DiscountScope;
  promotionId: UUID;
  ruleId: UUID;
  variantId: UUID | null;
  promotionName: string;
  voucherCode: string | null;
  amount: Money;
}

export type CartQuote = Pick<CheckoutQuote, 'items' | 'amounts' | 'discounts'>;
export interface CartQuoteInput { items: CheckoutItemInput[]; voucherCode?: string; }

export interface CheckoutQuote {
  quoteToken: string;
  expiresAt: ISODateTime;
  items: QuotedOrderItem[];
  amounts: OrderAmounts;
  discounts: AppliedDiscount[];
}

export interface CreateOrderInput extends CheckoutInput {
  quoteToken: string;
}

export interface UpdatePendingOrderInput extends CreateOrderInput {
  version: number;
}

export interface OrderCancelInput {
  version: number;
  reason: string;
}

// ================= ORDERS, PAYMENTS, REFUNDS =================
export interface OrderItem extends QuotedOrderItem {
  id: UUID;
}

export interface OrderStatusHistory {
  id: UUID;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  performedByName: string | null;
  createdAt: ISODateTime;
}

export interface Payment {
  id: UUID;
  orderId: UUID;
  method: PaymentMethod;
  amount: Money;
  status: PaymentStatus;
  reference: string | null;
  note: string | null;
  paidAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface CreateOrderPaymentInput {
  method: PaymentMethod;
  amount: Money;
  reference?: string;
  note?: string;
}

export interface PaymentActionInput {
  reference?: string;
  note?: string;
}

export interface PaymentFailInput {
  note: string;
}

export interface Refund {
  id: UUID;
  orderId: UUID;
  paymentId: UUID;
  amount: Money;
  status: RefundStatus;
  reference: string | null;
  reason: string | null;
  refundedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface OrderSummary {
  id: UUID;
  version: number;
  orderCode: string;
  customerId: UUID;
  customerName: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  totalAmount: Money;
  paidAmount: Money;
  refundedAmount: Money;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface OrderDetail extends OrderSummary {
  recipientName: string;
  recipientPhone: string;
  addressLine: string;
  provinceName: string;
  wardName: string;
  note: string | null;
  amounts: OrderAmounts;
  items: OrderItem[];
  discounts: AppliedDiscount[];
  payments: Payment[];
  refunds: Refund[];
  statusHistory: OrderStatusHistory[];
  confirmedAt: ISODateTime | null;
  shippedAt: ISODateTime | null;
  completedAt: ISODateTime | null;
  cancelledAt: ISODateTime | null;
  cancellationReason: string | null;
}

// ================= INVOICES =================
export interface Invoice extends EntityMetadata {
  invoiceCode: string;
  orderId: UUID;
  orderCode: string;
  employeeId: UUID;
  employeeName: string;
  status: DocumentStatus;
  issuedAt: ISODateTime | null;
  note: string | null;
  totalAmount: Money;
}

export interface InvoiceItem {
  id: UUID;
  productId: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
}

export interface InvoiceDetail extends Invoice {
  items: InvoiceItem[];
}

export interface CreateInvoiceInput {
  note?: string;
}

export interface InvoiceUpdateInput {
  note: string;
  version: number;
}

// ================= SUPPLIERS & GOODS RECEIPTS =================
export interface Supplier extends EntityMetadata {
  code: string;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  status: ActiveStatus;
}

export interface SupplierInput {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  status: ActiveStatus;
}

export interface SupplierVariant extends EntityMetadata {
  supplierId: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  quotedCostPrice: Money;
  status: ActiveStatus;
}

export interface SupplierVariantInput {
  variantId: UUID;
  quotedCostPrice: Money;
  status: ActiveStatus;
}

export interface GoodsReceiptItem {
  id: UUID;
  productId: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  quantity: number;
  unitCost: Money;
  lineTotal: Money;
}

export interface GoodsReceipt extends EntityMetadata {
  receiptCode: string;
  supplierId: UUID;
  supplierName: string;
  employeeId: UUID;
  employeeName: string;
  receivedAt: ISODateTime;
  status: DocumentStatus;
  note: string | null;
  totalAmount: Money;
}

export interface GoodsReceiptDetail extends GoodsReceipt {
  items: GoodsReceiptItem[];
}

export interface GoodsReceiptItemInput {
  variantId: UUID;
  quantity: number;
  /** Enterable quoted cost; defaults to the supplier/SKU quote when omitted. Posting syncs the official cost. */
  unitCost?: Money;
}

export interface GoodsReceiptInput {
  supplierId: UUID;
  receivedAt: ISODateTime;
  note?: string;
  items: GoodsReceiptItemInput[];
}

// ================= INVENTORY & ADJUSTMENTS =================
export interface InventoryBalance {
  variantId: UUID;
  productId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  stockQuantity: number;
  lowStockThreshold: number;
  updatedAt: ISODateTime;
}

export interface StockMovement {
  id: UUID;
  variantId: UUID;
  sku: string;
  type: StockMovementType;
  quantityDelta: number;
  quantityAfter: number;
  sourceType: string;
  sourceId: UUID;
  performedByName: string | null;
  note: string | null;
  createdAt: ISODateTime;
}

export interface InventoryAdjustmentItem {
  id: UUID;
  variantId: UUID;
  productName: string;
  variantName: string;
  sku: string;
  quantityDelta: number;
}

export interface InventoryAdjustment extends EntityMetadata {
  adjustmentCode: string;
  employeeId: UUID;
  employeeName: string;
  status: DocumentStatus;
  reason: string;
  postedAt: ISODateTime | null;
}

export interface InventoryAdjustmentDetail extends InventoryAdjustment {
  items: InventoryAdjustmentItem[];
}

export interface InventoryAdjustmentItemInput {
  variantId: UUID;
  quantityDelta: number;
}

export interface InventoryAdjustmentInput {
  reason: string;
  items: InventoryAdjustmentItemInput[];
}

// ================= PROMOTIONS & VOUCHERS =================
export interface Promotion extends EntityMetadata {
  maxUses: number | null;
  committedUses: number;
  type: PromotionType;
  hasConditions: boolean;
  code: string;
  name: string;
  description: string | null;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: PromotionStatus;
  hasUsage: boolean;
}

export interface PromotionInput {
  maxUses?: number | null;
  type: PromotionType;
  name: string;
  description: string | null;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: PromotionStatus;
}

/** Atomic editor for one voucher per program; no separate description, status or program usage cap. */
export interface VoucherProgramInput {
  name: string;
  /** Custom 1–255 character code; trimmed, uppercased and unique without case sensitivity. */
  code: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: string;
  maxDiscountAmount?: Money | null;
  minOrderAmount?: Money;
  maxUses?: number | null;
  perCustomerLimit?: number;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED';
}

export interface VoucherProgram {
  promotion: Promotion;
  voucher: Voucher;
}

export interface ProductPromotionRule extends EntityMetadata {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  code: string;
  hasUsage: boolean;
  promotionId: UUID;
  productId: UUID;
  variantId: UUID | null;
  discountPercent: Percentage;
  minQuantity: number;
  maxDiscountAmount: Money | null;
}

export interface ProductPromotionRuleInput {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  productId: UUID;
  variantId: UUID | null;
  discountPercent: Percentage;
  minQuantity: number;
  maxDiscountAmount: Money | null;
}

export interface OrderPromotionRule extends EntityMetadata {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  code: string;
  hasUsage: boolean;
  promotionId: UUID;
  minOrderAmount: Money;
  discountPercent: Percentage;
  maxDiscountAmount: Money | null;
}

export interface OrderPromotionRuleInput {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  minOrderAmount: Money;
  discountPercent: Percentage;
  maxDiscountAmount: Money | null;
}

export interface Voucher extends EntityMetadata {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  hasUsage: boolean;
  promotionId: UUID;
  code: string;
  discountPercent: Percentage;
  minOrderAmount: Money;
  maxDiscountAmount: Money | null;
  maxUses: number | null;
  usedCount: number;
  reservedCount: number;
  perCustomerLimit: number;
  status: ActiveStatus;
}

export interface VoucherInput {
  discountType?: 'PERCENT' | 'FIXED';
  discountAmount?: Money | null;
  /** Custom code, or omit to allocate the next automatic VC code. */
  code?: string;
  discountPercent: Percentage;
  minOrderAmount: Money;
  maxDiscountAmount: Money | null;
  maxUses: number | null;
  perCustomerLimit: number;
  status: ActiveStatus;
}

// ================= DASHBOARD =================
export interface DashboardMetric {
  key: string;
  label: string;
  value: string;
  unit: DashboardMetricUnit;
}

export interface DashboardSeriesPoint {
  period: string;
  value: string;
}

export interface DashboardSeries {
  key: string;
  name: string;
  unit: DashboardMetricUnit;
  points: DashboardSeriesPoint[];
}

export interface DashboardColumn {
  key: string;
  label: string;
  type: DashboardColumnType;
}

export interface DashboardRow {
  key: string;
  values: Record<string, string | number | null>;
  sourceType: DashboardSourceType | null;
  sourceId: UUID | null;
}

export interface DashboardData {
  metrics: DashboardMetric[];
  series: DashboardSeries[];
  columns: DashboardColumn[];
  rows: DashboardRow[];
  meta: PaginationMeta;
}


// ================= BANNERS =================
export interface Banner extends EntityMetadata {
  code: string;
  title: string;
  subtitle: string | null;
  mediaId: UUID;
  imageUrl: string | null;
  linkUrl: string | null;
  sortOrder: number;
  status: ActiveStatus;
}

export interface PublicBanner {
  id: UUID;
  code: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkUrl: string | null;
  sortOrder: number;
  status: ActiveStatus;
}

export interface CreateBannerInput {
  title: string;
  subtitle?: string | null;
  mediaId: UUID;
  linkUrl?: string | null;
  sortOrder?: number;
  status?: ActiveStatus;
}

export interface UpdateBannerInput {
  version: number;
  title?: string;
  subtitle?: string | null;
  mediaId?: UUID;
  linkUrl?: string | null;
  sortOrder?: number;
  status?: ActiveStatus;
}

export interface BannerFilterQuery extends ListQuery {
  status?: ActiveStatus;
  sortBy?: "code" | "sortOrder" | "createdAt" | "updatedAt";
  sortOrder?: "asc" | "desc";
}

