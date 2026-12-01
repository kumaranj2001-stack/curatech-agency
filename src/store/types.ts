export type Role = "admin" | "staff";
export type UserRole = "superadmin" | "developer" | "admin" | "staff";

/* Roles with full multi-branch oversight (super admin + legacy developer) */
export const isOverseer = (role?: string) => role === "superadmin" || role === "developer";
/* Roles with admin-level operational privileges */
export const isAdminLike = (role?: string) => role === "admin" || isOverseer(role);

export interface Branch {
  id: string;
  name: string;
  code: string; // short code like "AG001"
  storeName?: string;   // agency display name on invoices
  address?: string;     // registered address
  gstNumber?: string;   // agency GSTIN
  dlNumber?: string;    // agency wholesale Drug License (20B, 21B)
  fssaiNumber?: string; // FSSAI license number
  phone?: string;
  email?: string;
  bankName?: string;
  bankAccount?: string;
  bankIfsc?: string;
  bankBranch?: string;
  active: boolean;
  createdAt: string;
}

export interface User {
  id: string;
  username: string;
  password: string;
  name: string;
  role: UserRole;
  branchId?: string; // for admin/staff - which branch they belong to
  active: boolean;
  createdAt: string;
}

export interface Medicine {
  id: string;
  branchId?: string;
  name: string;
  batch: string;
  purchasePrice: number; // Cost Price from manufacturer
  sellingPrice: number;  // Price to Retailer (PTR)
  stock: number;         // Total available packs/units
  supplier: string;      // Pharma manufacturing company / C&F
  expiry: string;
  mfgDate?: string;
  gst: number;
  narcotic?: boolean;
  minStock?: number;     // manual low-stock threshold (default 10)
  mrp?: number;          // Maximum Retail Price
  ptr?: number;          // Price to Retailer
  pack?: string;         // Pack size e.g. "10x10", "1x15", "100ml"
  hsn?: string;          // HSN code e.g. "3004"
  company?: string;      // Brand / Manufacturer name
  shelfLocation?: string;// Warehouse rack / bin location
}

/* Per-medicine low-stock threshold — editable so small-pack drugs don't false-alarm */
export const minStockOf = (m: { minStock?: number }): number => m.minStock ?? 10;

export interface Patient {
  id: string;
  branchId?: string;
  name: string;          // Retail Pharmacy / Chemist Store Name
  phone: string;
  address?: string;      // Shop address
  pharmacyName?: string; // Retail Pharmacy Shop Name
  dlNumber?: string;     // Retailer Drug License No. (20B / 21B)
  gstNumber?: string;    // Retailer GSTIN
  contactPerson?: string;// Pharmacist / Chemist In-Charge
  areaRoute?: string;    // Delivery route / beat / area
  creditDays?: number;   // Payment credit limit period (e.g. 15, 21, 30 days)
  creditLimit?: number;  // Credit limit in rupees (₹)
  email?: string;
  fssaiNumber?: string;
  drugLicenseUrl?: string; // Uploaded copy of Drug License
  drugLicenseName?: string;
  // Legacy compatibility fields:
  prescriptionUrl?: string;
  prescriptionName?: string;
  doctorName?: string;
  prescriptionDate?: string;
  prescriptionNumber?: string;
  doctorRegNo?: string;
  createdAt: string;
}

export interface InvoiceItem {
  medicineId: string;
  name: string;
  batch: string;
  qty: number;           // Billed Quantity
  price: number;         // PTR / Wholesale rate to retailer
  gst: number;
  narcotic?: boolean;
  freeQty?: number;      // Scheme / Bonus free quantity (e.g. 10+1)
  mrp?: number;          // Maximum Retail Price for retailer reference
  ptr?: number;          // Rate (Price to Retailer)
  hsn?: string;          // HSN Code
  pack?: string;         // Pack info
  discountPct?: number;  // Trade discount %
  lineTotal?: number;    // Net line amount
}

export type PaymentMethod = "cash" | "card" | "upi" | "credit" | "bank";

export interface Invoice {
  id: string;
  branchId?: string;
  number: string;
  patientId?: string;    // Retail Pharmacy ID
  patientName: string;   // Retail Pharmacy Name
  patientPhone?: string;
  pharmacyName?: string; // Retail Pharmacy Name
  dlNumber?: string;     // Retailer Drug License No (20B, 21B)
  gstNumber?: string;    // Retailer GSTIN
  areaRoute?: string;    // Delivery Route / Beat
  creditDays?: number;   // Credit days allowed
  dueDate?: string;      // Payment Due Date (YYYY-MM-DD)
  paymentStatus?: "paid" | "credit_pending" | "partial";
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  discountType: "fixed" | "percent";
  discountValue: number;
  taxAmount: number;
  total: number;
  date: string;
  createdBy: string;
  paymentMethod?: PaymentMethod;
  posRef?: string;       // Reference / Cheque / Transaction No
  hasNarcotic?: boolean;
  notes?: string;
  // Legacy compatibility fields:
  doctorName?: string;
  prescriptionNumber?: string;
  prescriptionDate?: string;
  doctorRegNo?: string;
  prescriptionUrl?: string;
  prescriptionName?: string;
}

export interface PaymentSettings {
  digitalEnabled?: boolean; // toggle to manage "Digital Payments mode" for each branch independently
  upiQr?: string;   // data URL of the merchant UPI QR
  upiId?: string;   // e.g. name@bank
  upiName?: string; // payee display name
  bankName?: string;
  bankAccount?: string;
  bankIfsc?: string;
  bankBranch?: string;
}

export interface StoreProfile {
  name?: string;      // agency display name
  address?: string;   // registered address
  contact?: string;   // phone / contact
  gstNumber?: string; // agency GSTIN
  dlNumber?: string;  // wholesale drug license (20B, 21B)
}

export interface Supplier {
  id: string;
  branchId?: string;
  name: string;
  contact: string;
  address?: string;
  email?: string;
  gstNumber?: string; // supplier GSTIN
  diNumber?: string; // Drug Inspector / Drug License number
  fixedDiscount?: number; // agency-wise overall discount fixation %
}

export interface PurchaseItem {
  medicineId?: string;
  name: string;
  batch: string;
  qty: number;
  strips: number;
  tabsPerStrip: number;
  freeStrips: number;
  purchasePrice: number;
  sellingPrice: number;
  expiry: string;
  igst: number;
  cgst: number;
  sgst: number;
  /* extended GRN-entry matrix (optional, backward compatible) */
  discountPct?: number;
  discountAmt?: number;
  gross?: number;
  grossTaxable?: number;
  taxPct?: number;
  taxValue?: number;
  extraCharges?: number;
  lineDeductions?: number;
  lineAdditions?: number;
  purchaseTotal?: number;
  resaleQty?: number;
  costPrice?: number;
  marginPct?: number;
  mrpUnit?: number;
  mrpStrip?: number;
  mfgDate?: string;
  shelfLifeDays?: number;
  resaleGross?: number;
  salesTax?: number;
  resaleTotal?: number;
  value?: number;
  unit?: string;
}

export interface GrnAdjustment {
  id: string;
  desc: string;
  amount: number;
}

export interface GRN {
  id: string;
  branchId?: string;
  number: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  date: string;
  items: PurchaseItem[];
  subtotal: number;
  agencyDiscountPct: number;
  agencyDiscountAmt: number;
  specialDiscount: number;
  taxAmount: number;
  total: number;
  status: "pending" | "approved" | "rejected";
  createdBy: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedReason?: string;
  canModify?: boolean; // discount fixation can be modified on this GRN
  attachedInvoiceName?: string;
  aiExtracted?: boolean;
  modelUsed?: string;
  extractedAt?: string;
}

export interface ReturnEntry {
  id: string;
  branchId?: string;
  type: "sales" | "purchase" | "short-expiry";
  refNumber?: string;
  medicineId: string;
  medicineName: string;
  batch: string;
  qty: number;
  reason: string;
  date: string;
  createdBy: string;
}

export interface AuditLog {
  id: string;
  branchId?: string;
  user: string;
  action: string;
  details?: string;
  timestamp: string;
}

export interface AppData {
  branches: Branch[];
  users: User[];
  medicines: Medicine[];
  patients: Patient[];
  invoices: Invoice[];
  suppliers: Supplier[];
  grns: GRN[];
  returns: ReturnEntry[];
  audit: AuditLog[];
  counters: { invoice: number; grn: number };
}

/* ── Developer-controlled feature flags (synced via the meta doc) ─────── */
export interface FeatureFlags {
  pdfInvoices: boolean;
  pdfInventory: boolean;
  prescriptionUpload: boolean;
  filterLowStock: boolean;
  filterNearExpiry?: boolean;
  filterExp30: boolean;
  filterExp60: boolean;
  filterExp90: boolean;
  filterExpired: boolean;
  filterNarcotic?: boolean;
  pdfFilterLowStock: boolean;
  pdfFilterExp30: boolean;
  pdfFilterExp60: boolean;
  pdfFilterExp90: boolean;
  pdfFilterExpired: boolean;
  pdfFilterNarcotic?: boolean;
  grnAutoFill: boolean;
  btnSavePdf: boolean;
  btnWhatsApp: boolean;
  grnModule: boolean;
  auditEnabled: boolean;
  auditRetention30: boolean;
  auditRetention60: boolean;
  auditRetentionLifetime: boolean;
  paymentsMaster: boolean;
  payDigital: boolean;
  payPos: boolean;
  dashLowStock: boolean;
  dashOutStock: boolean;
  dashExpired: boolean;
  dashExp30: boolean;
  dashExp60: boolean;
  dashExp90: boolean;
  dashChart7d: boolean;
  dashChart6m: boolean;
  repDaily: boolean;
  repDailyPdf: boolean;
  repMonthly: boolean;
  repMonthlyPdf: boolean;
  repPurchases: boolean;
  repPurchasesPdf: boolean;
  repStock: boolean;
  repStockPdf: boolean;
  repExpiry: boolean;
  repExpiryPdf: boolean;
  repPL: boolean;
  repPLPdf: boolean;
  repTax: boolean;
  repTaxPdf: boolean;
  repUser: boolean;
  repUserPdf: boolean;
  repUserSales: boolean;
  repUserSalesPdf: boolean;
  narcoticPrescriptionRequired: boolean;
}

/* ── Developer-controlled staff / account plans (mutually exclusive) ──── */
export type StaffPlanTier = 1 | 2 | 3 | 4 | 5;

export interface StaffPlanLimits {
  superadmin: number;
  admin: number;
  staff: number;
}

export interface CustomRoleLimit {
  enabled: boolean;
  quantity: number;
  isUnlimited?: boolean;
}

export interface CustomStaffLimits {
  superadmin: CustomRoleLimit;
  admin: CustomRoleLimit;
  staff: CustomRoleLimit;
}

export const DEFAULT_CUSTOM_LIMITS: CustomStaffLimits = {
  superadmin: { enabled: true, quantity: 2, isUnlimited: false },
  admin: { enabled: true, quantity: 5, isUnlimited: false },
  staff: { enabled: true, quantity: 15, isUnlimited: false },
};

export const STAFF_PLAN_OPTIONS: {
  tier: StaffPlanTier;
  label: string;
  hint: string;
  limits: StaffPlanLimits;
}[] = [
  { tier: 1, label: "Option 1 — One admin, two staff", hint: "Permits 1 admin (to manage staff) and 2 staff members. No super admin. Single branch only.", limits: { superadmin: 0, admin: 1, staff: 2 } },
  { tier: 2, label: "Option 2 — Two admins, three staff", hint: "Permits 2 admins and 3 staff members. Single branch only.", limits: { superadmin: 0, admin: 2, staff: 3 } },
  { tier: 3, label: "Option 3 — Two admins, four staff", hint: "Permits 2 admins and 4 staff members. Single branch only.", limits: { superadmin: 0, admin: 2, staff: 4 } },
  { tier: 4, label: "Option 4 — Full roster", hint: "Permits super admin, admins, and unlimited staff. Multi-branch switching and new branches are enabled.", limits: { superadmin: 5, admin: 10, staff: Number.POSITIVE_INFINITY } },
  { tier: 5, label: "Option 5 — Fully Customizable", hint: "Custom role quotas defined by Super Admin. Select specific user roles and define exact quantities allowed.", limits: { superadmin: 2, admin: 5, staff: 15 } },
];

export const planAllowsMultiBranch = (tier: StaffPlanTier) => tier === 4 || tier === 5;

export const DEFAULT_STAFF_PLAN: StaffPlanTier = 4;

export const normalizeCustomLimits = (raw: unknown): CustomStaffLimits => {
  if (!raw || typeof raw !== "object") return DEFAULT_CUSTOM_LIMITS;
  const obj = raw as Record<string, unknown>;
  const parseRole = (val: unknown, fallbackQty: number): CustomRoleLimit => {
    if (typeof val === "number") {
      const isUnlimited = !Number.isFinite(val);
      return { enabled: val > 0, quantity: isUnlimited ? Number.POSITIVE_INFINITY : Math.max(0, val), isUnlimited };
    }
    if (val && typeof val === "object") {
      const r = val as Record<string, unknown>;
      const enabled = r.enabled !== false;
      const isUnlimited = Boolean(r.isUnlimited || r.quantity === null || !Number.isFinite(Number(r.quantity)));
      const quantity = isUnlimited ? Number.POSITIVE_INFINITY : Math.max(0, Number(r.quantity) ?? fallbackQty);
      return { enabled, quantity, isUnlimited };
    }
    return { enabled: true, quantity: fallbackQty, isUnlimited: false };
  };
  return {
    superadmin: parseRole(obj.superadmin, 2),
    admin: parseRole(obj.admin, 5),
    staff: parseRole(obj.staff, 15),
  };
};

export const staffPlanLimits = (tier: StaffPlanTier, customLimits?: CustomStaffLimits): StaffPlanLimits => {
  if (tier === 5) {
    const limits = customLimits ? normalizeCustomLimits(customLimits) : DEFAULT_CUSTOM_LIMITS;
    return {
      superadmin: limits.superadmin.enabled ? (limits.superadmin.isUnlimited ? Number.POSITIVE_INFINITY : limits.superadmin.quantity) : 0,
      admin: limits.admin.enabled ? (limits.admin.isUnlimited ? Number.POSITIVE_INFINITY : limits.admin.quantity) : 0,
      staff: limits.staff.enabled ? (limits.staff.isUnlimited ? Number.POSITIVE_INFINITY : limits.staff.quantity) : 0,
    };
  }
  return STAFF_PLAN_OPTIONS.find((o) => o.tier === tier)?.limits ?? STAFF_PLAN_OPTIONS[0].limits;
};

export const isStaffPlanTier = (value: unknown): value is StaffPlanTier =>
  value === 1 || value === 2 || value === 3 || value === 4 || value === 5 ||
  value === "1" || value === "2" || value === "3" || value === "4" || value === "5";

export const parseStaffPlanTier = (value: unknown): StaffPlanTier => {
  const n = Number(value);
  if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n as StaffPlanTier;
  return DEFAULT_STAFF_PLAN;
};

export const formatPlanCap = (n: number) => (Number.isFinite(n) ? String(n) : "unlimited");

export const roleQuota = (limits: StaffPlanLimits, role: UserRole): number => {
  if (role === "staff") return limits.staff;
  if (role === "admin") return limits.admin;
  if (role === "superadmin") return limits.superadmin;
  return Number.POSITIVE_INFINITY;
};

export const canCreateAccount = (
  users: { id: string; role: UserRole }[],
  role: UserRole,
  tier: StaffPlanTier,
  customLimitsOrExceptId?: CustomStaffLimits | string,
  maybeExceptId?: string
): { ok: boolean; message?: string } => {
  if (role === "developer") return { ok: true };

  let customLimits: CustomStaffLimits | undefined;
  let exceptId: string | undefined;

  if (typeof customLimitsOrExceptId === "string") {
    exceptId = customLimitsOrExceptId;
  } else if (customLimitsOrExceptId && typeof customLimitsOrExceptId === "object") {
    customLimits = customLimitsOrExceptId;
    exceptId = maybeExceptId;
  } else {
    exceptId = maybeExceptId;
  }

  const limits = staffPlanLimits(tier, customLimits);
  const max = roleQuota(limits, role);
  const used = users.filter((u) => u.role === role && u.id !== exceptId).length;
  const label = role === "staff" ? "staff" : role === "admin" ? "admin" : "super admin";
  if (max <= 0) {
    return { ok: false, message: `The selected plan does not permit ${label} accounts.` };
  }
  if (used >= max) {
    return {
      ok: false,
      message: `This plan allows ${formatPlanCap(max)} ${label} account${max === 1 ? "" : "s"}. The limit has been reached.`,
    };
  }
  return { ok: true };
};

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  pdfInvoices: true,
  pdfInventory: true,
  prescriptionUpload: true,
  filterLowStock: true,
  filterNearExpiry: true,
  filterExp30: true,
  filterExp60: true,
  filterExp90: true,
  filterExpired: true,
  filterNarcotic: true,
  pdfFilterLowStock: true,
  pdfFilterExp30: true,
  pdfFilterExp60: true,
  pdfFilterExp90: true,
  pdfFilterExpired: true,
  pdfFilterNarcotic: true,
  grnAutoFill: true,
  btnSavePdf: true,
  btnWhatsApp: true,
  grnModule: true,
  auditEnabled: true,
  auditRetention30: true,
  auditRetention60: false,
  auditRetentionLifetime: false,
  paymentsMaster: true,
  payDigital: true,
  payPos: false,
  dashLowStock: true,
  dashOutStock: true,
  dashExpired: true,
  dashExp30: true,
  dashExp60: true,
  dashExp90: true,
  dashChart7d: true,
  dashChart6m: true,
  repDaily: true,
  repDailyPdf: true,
  repMonthly: true,
  repMonthlyPdf: true,
  repPurchases: true,
  repPurchasesPdf: true,
  repStock: true,
  repStockPdf: true,
  repExpiry: true,
  repExpiryPdf: true,
  repPL: true,
  repPLPdf: true,
  repTax: true,
  repTaxPdf: true,
  repUser: true,
  repUserPdf: true,
  repUserSales: true,
  repUserSalesPdf: true,
  narcoticPrescriptionRequired: true,
};

export const getAuditRetentionDays = (flags: FeatureFlags): number | null => {
  if (flags.auditRetentionLifetime) return null;
  if (flags.auditRetention60) return 60;
  return 30; // default 30 days
};

export const getAuditRetentionMs = (flags: FeatureFlags): number | null => {
  const days = getAuditRetentionDays(flags);
  return days === null ? null : days * 24 * 60 * 60 * 1000;
};
