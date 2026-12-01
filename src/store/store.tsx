import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase, isSupabaseConfigured } from "../supabase";
import type { AppData, AuditLog, Branch, FeatureFlags, GRN, Invoice, Medicine, Patient, PaymentSettings, ReturnEntry, StaffPlanTier, Supplier, User, CustomStaffLimits } from "./types";
import { DEFAULT_FEATURE_FLAGS, DEFAULT_STAFF_PLAN, DEFAULT_CUSTOM_LIMITS, normalizeCustomLimits, isStaffPlanTier, parseStaffPlanTier, planAllowsMultiBranch, getAuditRetentionMs } from "./types";

const DATA_KEY = "guru_pharma_data_v3";
const SESSION_KEY = "guru_pharma_session_v3";
const BRANCH_SESSION_KEY = "guru_pharma_session_branch_v3";
const STAFF_PLAN_KEY = "guru_staff_plan_tier_v2";
const CUSTOM_LIMITS_KEY = "guru_custom_staff_limits_v2";

const COLLECTIONS = {
  branches: "gp_branches",
  users: "gp_users",
  medicines: "gp_medicines",
  patients: "gp_patients",
  invoices: "gp_invoices",
  suppliers: "gp_suppliers",
  grns: "gp_grns",
  returns: "gp_returns",
  audit: "gp_audit",
  meta: "gp_meta",
} as const;

/* Starter branch seeded on first run — Pharma Agency Hub */
const starterBranch: Branch = {
  id: "br_main",
  name: "Main Agency Hub",
  code: "AG001",
  storeName: "Guru Pharma Agency (Wholesale Distributors)",
  address: "Plot 42, Pharma Complex,\nWholesale Medicine Market,\nChennai - 600001",
  phone: "+91 98400 12345",
  gstNumber: "33AAAAA0000A1Z5",
  dlNumber: "DL: 20B/1124/2021, 21B/1124/2021",
  fssaiNumber: "12421008000456",
  email: "orders@gurupharmaagency.com",
  bankName: "HDFC Bank",
  bankAccount: "50200012345678",
  bankIfsc: "HDFC0001234",
  bankBranch: "Central Wholesale Branch",
  active: true,
  createdAt: new Date().toISOString(),
};

const defaultUsers: User[] = [
  {
    id: "u_developer",
    username: "guru",
    password: "kumaran",
    name: "Agency Owner",
    role: "developer",
    active: true,
    createdAt: new Date().toISOString(),
  },
];

/* Dummy record identifiers to ensure completely clean database state */
const DUMMY_IDS = new Set([
  "p_apollo",
  "p_sridevi",
  "p_medplus",
  "m_aug625",
  "m_pan40",
  "m_dolo650",
  "m_telma40",
  "sup_gsk",
  "sup_alkem",
  "sup_micro",
  "u_super",
  "u_admin",
  "u_staff",
]);

/* Clean start: one depot hub, only the developer login, and completely empty data collections */
const seedData = (): AppData => ({
  branches: [starterBranch],
  users: defaultUsers,
  medicines: [],
  patients: [],
  invoices: [],
  suppliers: [],
  grns: [],
  returns: [],
  audit: [],
  counters: { invoice: 1000, grn: 500 },
});

type EntityKey = "branches" | "users" | "medicines" | "patients" | "invoices" | "suppliers" | "grns" | "returns" | "audit";

const ENTITY_KEYS: EntityKey[] = ["branches", "users", "medicines", "patients", "invoices", "suppliers", "grns", "returns", "audit"];

type SupabaseSlices = Record<EntityKey, unknown[]>;

function getLocalData(): AppData | null {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (raw) return JSON.parse(raw) as AppData;
  } catch {}
  return null;
}

function saveLocalData(data: AppData) {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
}

function ensureDefaults(data: AppData): AppData {
  const next: AppData = {
    ...seedData(),
    ...data,
    branches: [...(data.branches || [])],
    users: [...(data.users || [])],
    medicines: [...(data.medicines || [])],
    patients: [...(data.patients || [])],
    invoices: [...(data.invoices || [])],
    suppliers: [...(data.suppliers || [])],
    grns: [...(data.grns || [])],
    returns: [...(data.returns || [])],
    audit: [...(data.audit || [])],
    counters: data.counters || { invoice: 1000, grn: 500 },
  };

  if (!next.branches.find((b) => b.id === starterBranch.id)) {
    next.branches.unshift(starterBranch);
  } else {
    const bIdx = next.branches.findIndex((b) => b.id === starterBranch.id);
    if (bIdx !== -1 && !next.branches[bIdx].dlNumber) {
      next.branches[bIdx] = {
        ...starterBranch,
        ...next.branches[bIdx],
        storeName: next.branches[bIdx].storeName || starterBranch.storeName,
        dlNumber: next.branches[bIdx].dlNumber || starterBranch.dlNumber,
        bankName: next.branches[bIdx].bankName || starterBranch.bankName,
        bankAccount: next.branches[bIdx].bankAccount || starterBranch.bankAccount,
        bankIfsc: next.branches[bIdx].bankIfsc || starterBranch.bankIfsc,
      };
    }
  }

  // Clean out any legacy dummy records
  next.patients = (next.patients || []).filter((p) => !DUMMY_IDS.has(p.id));
  next.medicines = (next.medicines || []).filter((m) => !DUMMY_IDS.has(m.id));
  next.suppliers = (next.suppliers || []).filter((s) => !DUMMY_IDS.has(s.id));

  // Remove legacy pre-seeded default non-developer logins (u_super, u_admin, u_staff)
  const legacyDefaultIds = new Set(["u_super", "u_admin", "u_staff"]);
  next.users = (next.users || []).filter(
    (u) =>
      u.role === "developer" ||
      (!legacyDefaultIds.has(u.id) &&
       !["super", "staff123"].includes(u.username) &&
       !(u.username === "kumaran" && u.role === "admin" && u.id === "u_admin"))
  );

  defaultUsers.forEach((user) => {
    if (!next.users.find((u) => u.username === user.username)) next.users.push(user);
  });
  // The owner account is always the Developer / Agency Owner
  const guru = next.users.find((u) => u.username === "guru" || u.id === "u_developer");
  if (guru && guru.role !== "developer") {
    guru.role = "developer";
    guru.name = "Agency Owner";
  }
  return next;
}

function initialData(): AppData {
  return ensureDefaults(getLocalData() || seedData());
}

/* ── Branch isolation engine ─────────────────────────────────────────────
   Every operational record carries a branchId. Non-developer users only
   ever SEE records from their own branch, and every record they write is
   stamped with their branch on commit — so Branch 1 and Branch 2 data
   stay fully separate in Supabase and on every device.                    */

const SCOPED_KEYS = ["medicines", "patients", "invoices", "suppliers", "grns", "returns", "audit"] as const;
type ScopedKey = (typeof SCOPED_KEYS)[number];

function scopeBranchOf(user: User | null, viewBranchId: string | null): string | null {
  if (!user) return null;
  if (user.role === "superadmin" || user.role === "developer") return viewBranchId; // overseer: all or focused branch
  return user.branchId || null; // no implicit primary branch — explicit assignment only
}

function inScope(record: { branchId?: string } | undefined, branchId: string | null): boolean {
  if (!branchId) return true;
  return (record?.branchId as string | undefined) === branchId;
}

function scopeData(full: AppData, branchId: string | null): AppData {
  if (!branchId) return full;
  const next = { ...full } as AppData;
  for (const key of SCOPED_KEYS) {
    (next as unknown as Record<ScopedKey, unknown[]>)[key] = (full[key] as Array<{ branchId?: string }>).filter((r) => inScope(r, branchId));
  }
  return next;
}

function mergeScoped(full: AppData, scopedNext: AppData, branchId: string | null): AppData {
  if (!branchId) return scopedNext;
  const next = { ...full } as AppData;
  for (const key of SCOPED_KEYS) {
    const incoming = (scopedNext[key] as Array<{ id: string; branchId?: string }>).map((r) =>
      r && r.branchId === undefined ? { ...r, branchId } : r
    );
    (next as unknown as Record<ScopedKey, unknown[]>)[key] = [
      ...(full[key] as Array<{ branchId?: string }>).filter((r) => !inScope(r, branchId)),
      ...incoming,
    ];
  }
  next.users = scopedNext.users;
  next.branches = scopedNext.branches;
  next.counters = scopedNext.counters;
  return next;
}

export interface BranchBackupFile {
  kind: "guru-branch";
  version: 1;
  branchId: string;
  exportedAt: string;
  data: AppData;
  payment?: PaymentSettings;
  profile?: import("./types").StoreProfile;
}

function stampBranch<T extends { branchId?: string }>(rows: T[] | undefined, branchId: string): T[] {
  return (rows || []).map((r) => ({ ...r, branchId }));
}

function sliceForBranch(full: AppData, branchId: string): AppData {
  const scoped = scopeData(full, branchId);
  return {
    ...scoped,
    branches: full.branches.filter((b) => b.id === branchId),
    users: full.users.filter((u) => u.branchId === branchId),
  };
}

function incomingForBranch(incoming: AppData, branchId: string): AppData {
  const hasTagged = SCOPED_KEYS.some((key) =>
    (incoming[key] as Array<{ branchId?: string }> | undefined)?.some((r) => r?.branchId === branchId)
  );
  if (hasTagged) return sliceForBranch(incoming, branchId);
  const users = (incoming.users || []).filter(
    (u) => u.role !== "developer" && u.role !== "superadmin" && (!u.branchId || u.branchId === branchId)
  );
  const branches = (incoming.branches || []).filter((b) => b.id === branchId);
  return {
    ...incoming,
    branches: branches.length ? branches : (incoming.branches || []).slice(0, 1),
    users,
  };
}

function mergeBranchRestore(full: AppData, incoming: AppData, branchId: string): AppData {
  const slice = incomingForBranch(incoming, branchId);
  const keepOthers = <T extends { branchId?: string }>(rows: T[]) => rows.filter((r) => r.branchId !== branchId);
  const incomingBranch = (slice.branches || []).find((b) => b.id === branchId) || (slice.branches || [])[0];
  const incomingUsers = (slice.users || [])
    .filter((u) => u.role !== "developer" && u.role !== "superadmin")
    .map((u) => ({ ...u, branchId }));

  return {
    ...full,
    branches: incomingBranch
      ? full.branches.map((b) => (b.id === branchId ? { ...incomingBranch, id: branchId } : b))
      : full.branches,
    users: [
      ...full.users.filter((u) => u.role === "developer" || u.role === "superadmin" || u.branchId !== branchId),
      ...incomingUsers,
    ],
    medicines: [...keepOthers(full.medicines), ...stampBranch(slice.medicines, branchId)],
    patients: [...keepOthers(full.patients), ...stampBranch(slice.patients, branchId)],
    invoices: [...keepOthers(full.invoices), ...stampBranch(slice.invoices, branchId)],
    suppliers: [...keepOthers(full.suppliers), ...stampBranch(slice.suppliers, branchId)],
    grns: [...keepOthers(full.grns), ...stampBranch(slice.grns, branchId)],
    returns: [...keepOthers(full.returns), ...stampBranch(slice.returns, branchId)],
    audit: [...keepOthers(full.audit), ...stampBranch(slice.audit, branchId)],
    counters: full.counters,
  };
}

export function parseBranchBackup(raw: unknown): { data: AppData; branchId?: string; payment?: PaymentSettings; profile?: import("./types").StoreProfile } {
  if (!raw || typeof raw !== "object") throw new Error("Invalid file");
  const obj = raw as Record<string, unknown>;
  if ((obj.kind === "guru-branch" || obj.kind === "curavite-branch") && obj.data && typeof obj.data === "object") {
    const data = obj.data as AppData;
    if (!Array.isArray(data.medicines)) throw new Error("Invalid file");
    return {
      data,
      branchId: typeof obj.branchId === "string" ? obj.branchId : undefined,
      payment: obj.payment as PaymentSettings | undefined,
      profile: obj.profile as import("./types").StoreProfile | undefined,
    };
  }
  const data = raw as AppData;
  if (!Array.isArray(data.medicines) && !Array.isArray(data.invoices)) throw new Error("Invalid file");
  return { data };
}

function removeUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => removeUndefined(item)) as T;
  if (value && typeof value === "object") {
    const next: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, val]) => {
      if (val !== undefined) next[key] = removeUndefined(val);
    });
    return next as T;
  }
  return value;
}

function stableStringify(value: unknown) {
  return JSON.stringify(removeUndefined(value));
}

function friendlyCloudError(err: unknown): string {
  if (!err) return "";
  const msg = err instanceof Error ? err.message : String((err as { message?: string })?.message || err);
  const code = (err as { code?: string })?.code || "";
  if (msg.includes("Could not find the table") || code === "PGRST205" || code === "42P01") {
    return "Supabase table 'public.agency_sync' not found. Run the 1-click SQL setup script in Settings → Cloud Backend to enable multi-device sync.";
  }
  if (msg.includes("JWT") || msg.includes("apikey") || code === "PGRST301") {
    return "Invalid Supabase credentials. Check your URL & Key in Settings → Cloud Backend.";
  }
  if (msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
    return "Network offline. Changes saved locally in browser and will sync when reconnected.";
  }
  return msg || "Cloud sync error.";
}

function sortByDateDesc<T extends { date?: string; createdAt?: string; timestamp?: string }>(items: T[]) {
  return [...items].sort((a, b) => {
    const av = a.timestamp || a.date || a.createdAt || "";
    const bv = b.timestamp || b.date || b.createdAt || "";
    return bv.localeCompare(av);
  });
}

function cleanDummySlice(key: EntityKey, items: unknown[]): unknown[] {
  if (key === "patients" || key === "medicines" || key === "suppliers") {
    return (items as { id?: string }[]).filter((x) => !x.id || !DUMMY_IDS.has(x.id));
  }
  if (key === "users") {
    return (items as User[]).filter(
      (u) =>
        u.role === "developer" ||
        (!DUMMY_IDS.has(u.id) &&
         !["super", "staff123"].includes(u.username) &&
         !(u.username === "kumaran" && u.role === "admin" && u.id === "u_admin"))
    );
  }
  return items;
}

function normalizeCloudData(slices: Partial<SupabaseSlices>, counters: AppData["counters"] | null): AppData {
  return ensureDefaults({
    branches: sortByDateDesc((slices.branches || []) as Branch[]),
    users: sortByDateDesc(cleanDummySlice("users", (slices.users || []) as User[]) as User[]),
    medicines: [...((slices.medicines || []) as Medicine[])].filter((m) => !DUMMY_IDS.has(m.id)).sort((a, b) => a.name.localeCompare(b.name)),
    patients: sortByDateDesc(((slices.patients || []) as Patient[]).filter((p) => !DUMMY_IDS.has(p.id))),
    invoices: sortByDateDesc((slices.invoices || []) as Invoice[]),
    suppliers: [...((slices.suppliers || []) as Supplier[])].filter((s) => !DUMMY_IDS.has(s.id)).sort((a, b) => a.name.localeCompare(b.name)),
    grns: sortByDateDesc((slices.grns || []) as GRN[]),
    returns: sortByDateDesc((slices.returns || []) as ReturnEntry[]),
    audit: sortByDateDesc((slices.audit || []) as AuditLog[]),
    counters: counters || { invoice: 1000, grn: 500 },
  });
}

async function syncSupabaseData(data: AppData, metaPatch?: Record<string, unknown>) {
  if (!supabase || !isSupabaseConfigured()) return;
  const ensured = ensureDefaults(data);
  const rows = ENTITY_KEYS.map((key) => ({
    id: COLLECTIONS[key],
    data: removeUndefined(ensured[key]),
    updated_at: new Date().toISOString(),
  }));

  if (metaPatch) {
    rows.push({
      id: COLLECTIONS.meta,
      data: removeUndefined({
        counters: ensured.counters,
        ...metaPatch,
        updatedAt: new Date().toISOString(),
      }),
      updated_at: new Date().toISOString(),
    });
  }

  const { error } = await supabase.from("agency_sync").upsert(rows, { onConflict: "id" });
  if (error) throw error;
}

interface StoreCtx {
  data: AppData;
  setData: (updater: (d: AppData) => AppData) => void;
  currentUser: User | null;
  currentBranch: Branch | null;
  viewBranchId: string | null;
  setViewBranchId: (id: string | null) => void;
  flags: FeatureFlags;
  setFlag: (key: keyof FeatureFlags, value: boolean) => void;
  setFlagsBatch: (patch: Partial<FeatureFlags>) => void;
  staffPlan: StaffPlanTier;
  setStaffPlan: (tier: StaffPlanTier, customLimits?: CustomStaffLimits) => void;
  customLimits: CustomStaffLimits;
  setCustomLimits: (limits: CustomStaffLimits) => void;
  payment: PaymentSettings;
  setPayment: (patch: Partial<PaymentSettings>) => void;
  branchPayments: Record<string, PaymentSettings>;
  setBranchPayment: (branchId: string, patch: Partial<PaymentSettings>) => void;
  branchProfiles: Record<string, import("./types").StoreProfile>;
  setBranchProfile: (branchId: string, patch: Partial<import("./types").StoreProfile>) => void;
  login: (username: string, password: string) => { ok: boolean; message?: string };
  logout: () => void;
  log: (action: string, details?: string) => void;
  cloudReady: boolean;
  cloudSyncing: boolean;
  cloudError: string;
  isCloudConfigured: boolean;
  buildBranchBackup: (branchId: string) => BranchBackupFile;
  restoreBranchBackup: (branchId: string, incoming: AppData, extras?: { payment?: PaymentSettings; profile?: import("./types").StoreProfile }) => void;
  syncNow: () => Promise<void>;
}

const Ctx = createContext<StoreCtx | null>(null);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [fullData, setDataRaw] = useState<AppData>(() => initialData());
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const actingRoleRef = useRef(currentUser?.role);
  actingRoleRef.current = currentUser?.role;
  const [currentBranch, setCurrentBranch] = useState<Branch | null>(() => {
    try {
      const raw = sessionStorage.getItem(BRANCH_SESSION_KEY);
      return raw ? (JSON.parse(raw) as Branch) : null;
    } catch {
      return null;
    }
  });
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudError, setCloudError] = useState("");
  // Super Admin branch switcher: null = all branches, otherwise focused branch id
  const [viewBranchId, setViewBranchId] = useState<string | null>(null);
  // Developer-controlled feature flags — synced through the meta doc
  const [flags, setFlags] = useState<FeatureFlags>(DEFAULT_FEATURE_FLAGS);
  const [staffPlan, setStaffPlanState] = useState<StaffPlanTier>(() => {
    try {
      const raw = localStorage.getItem(STAFF_PLAN_KEY);
      if (raw && isStaffPlanTier(raw)) return parseStaffPlanTier(raw);
    } catch {}
    return DEFAULT_STAFF_PLAN;
  });
  const [customLimits, setCustomLimitsState] = useState<CustomStaffLimits>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_LIMITS_KEY);
      if (raw) return normalizeCustomLimits(JSON.parse(raw));
    } catch {}
    return DEFAULT_CUSTOM_LIMITS;
  });

  const syncMetaDebounceRef = useRef<number | null>(null);
  const syncMetaToSupabase = useCallback((patch: Record<string, unknown>) => {
    if (!supabase || !isSupabaseConfigured()) return;
    if (syncMetaDebounceRef.current) clearTimeout(syncMetaDebounceRef.current);
    syncMetaDebounceRef.current = window.setTimeout(() => {
      const metaPayload = {
        counters: fullDataRef.current.counters,
        featureFlags: flagsRef.current,
        staffPlan: staffPlanRef.current,
        customLimits: customLimitsRef.current,
        branchPayments: branchPaymentsRef.current,
        branchProfiles: branchProfilesRef.current,
        payment: paymentRef.current,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      void supabase
        .from("agency_sync")
        .upsert(
          {
            id: COLLECTIONS.meta,
            data: removeUndefined(metaPayload),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        )
        .catch(() => {});
    }, 400);
  }, []);

  const setFlagsBatch = useCallback((patch: Partial<FeatureFlags>) => {
    setFlags((prev) => {
      const next = { ...prev, ...patch };
      syncMetaToSupabase({ featureFlags: next });
      const retentionMs = getAuditRetentionMs(next);
      if (retentionMs !== null) {
        const cutoff = Date.now() - retentionMs;
        setDataRaw((d) => {
          const filtered = d.audit.filter((e) => new Date(e.timestamp).getTime() >= cutoff);
          if (filtered.length !== d.audit.length) {
            const nextData = { ...d, audit: filtered };
            saveLocalData(nextData);
            return nextData;
          }
          return d;
        });
      }
      return next;
    });
  }, [syncMetaToSupabase]);

  const setFlag = useCallback((key: keyof FeatureFlags, value: boolean) => {
    setFlags((prev) => {
      const next = { ...prev, [key]: value };
      syncMetaToSupabase({ featureFlags: next });
      if (key === "auditRetention30" || key === "auditRetention60" || key === "auditRetentionLifetime") {
        const retentionMs = getAuditRetentionMs(next);
        if (retentionMs !== null) {
          const cutoff = Date.now() - retentionMs;
          setDataRaw((d) => {
            const filtered = d.audit.filter((e) => new Date(e.timestamp).getTime() >= cutoff);
            if (filtered.length !== d.audit.length) {
              const nextData = { ...d, audit: filtered };
              saveLocalData(nextData);
              return nextData;
            }
            return d;
          });
        }
      }
      return next;
    });
  }, [syncMetaToSupabase]);

  const setStaffPlan = useCallback((tier: StaffPlanTier, incomingCustomLimits?: CustomStaffLimits) => {
    const role = actingRoleRef.current;
    if (role !== "developer" && role !== "superadmin") return;
    const parsedTier = parseStaffPlanTier(tier);
    setStaffPlanState(parsedTier);
    try { localStorage.setItem(STAFF_PLAN_KEY, String(parsedTier)); } catch {}

    let normalizedLimits: CustomStaffLimits | undefined;
    if (incomingCustomLimits) {
      normalizedLimits = normalizeCustomLimits(incomingCustomLimits);
      setCustomLimitsState(normalizedLimits);
      try { localStorage.setItem(CUSTOM_LIMITS_KEY, JSON.stringify(normalizedLimits)); } catch {}
    }

    if (!planAllowsMultiBranch(parsedTier)) setViewBranchId(null);
    syncMetaToSupabase({
      staffPlan: parsedTier,
      ...(normalizedLimits ? { customLimits: normalizedLimits } : {}),
    });
  }, [syncMetaToSupabase]);

  const setCustomLimits = useCallback((limits: CustomStaffLimits) => {
    const role = actingRoleRef.current;
    if (role !== "developer" && role !== "superadmin") return;
    const normalized = normalizeCustomLimits(limits);
    setCustomLimitsState(normalized);
    try { localStorage.setItem(CUSTOM_LIMITS_KEY, JSON.stringify(normalized)); } catch {}
    syncMetaToSupabase({ customLimits: normalized });
  }, [syncMetaToSupabase]);

  // Payment settings (UPI QR etc.) — synced through the meta doc
  const [payment, setPaymentState] = useState<PaymentSettings>({});

  // Branch-level payment settings: { [branchId]: PaymentSettings }
  const [branchPayments, setBranchPayments] = useState<Record<string, PaymentSettings>>({});
  const paymentRef = useRef(payment);
  paymentRef.current = payment;

  // Branch-level store profiles (pharmacy name, address, contact, GSTIN)
  const [branchProfiles, setBranchProfiles] = useState<Record<string, import("./types").StoreProfile>>({});

  const setBranchProfile = useCallback((branchId: string, patch: Partial<import("./types").StoreProfile>) => {
    setBranchProfiles((prev) => {
      const current = prev[branchId] || {};
      const next = { ...current };
      (Object.keys(patch) as (keyof import("./types").StoreProfile)[]).forEach((k) => {
        const v = patch[k];
        if (v === undefined) {
          delete next[k];
        } else {
          next[k] = v;
        }
      });
      const allNext = { ...prev, [branchId]: next };
      syncMetaToSupabase({ branchProfiles: allNext });
      return allNext;
    });
  }, [syncMetaToSupabase]);

  const setBranchPayment = useCallback((branchId: string, patch: Partial<PaymentSettings>) => {
    setBranchPayments((prev) => {
      const current = prev[branchId] || {};
      const next: PaymentSettings = { ...current };
      (Object.keys(patch) as (keyof PaymentSettings)[]).forEach((k) => {
        const v = patch[k];
        if (v === undefined) {
          delete next[k];
        } else {
          next[k] = v;
        }
      });
      const allNext = { ...prev, [branchId]: next };
      syncMetaToSupabase({ branchPayments: allNext });
      return allNext;
    });
  }, [syncMetaToSupabase]);

  const setPayment = useCallback((patch: Partial<PaymentSettings>) => {
    setPaymentState((prev) => {
      const next: PaymentSettings = { ...prev };
      (Object.keys(patch) as (keyof PaymentSettings)[]).forEach((k) => {
        const v = patch[k];
        if (v === undefined) {
          delete next[k];
        } else {
          next[k] = v;
        }
      });
      syncMetaToSupabase({ payment: next });
      return next;
    });
  }, [syncMetaToSupabase]);

  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const currentBranchRef = useRef(currentBranch);
  currentBranchRef.current = currentBranch;
  const fullDataRef = useRef(fullData);
  fullDataRef.current = fullData;
  const viewBranchRef = useRef(viewBranchId);
  viewBranchRef.current = viewBranchId;
  const flagsRef = useRef(flags);
  flagsRef.current = flags;
  const staffPlanRef = useRef(staffPlan);
  staffPlanRef.current = staffPlan;
  const customLimitsRef = useRef(customLimits);
  customLimitsRef.current = customLimits;

  const setViewBranchIdGuarded = useCallback((id: string | null) => {
    if (id !== null && !planAllowsMultiBranch(staffPlanRef.current)) return;
    setViewBranchId(id);
  }, []);
  const branchPaymentsRef = useRef(branchPayments);
  branchPaymentsRef.current = branchPayments;
  const branchProfilesRef = useRef(branchProfiles);
  branchProfilesRef.current = branchProfiles;

  // Dynamic retention: respects developer-configured retention policy (30 days, 60 days, or lifetime)
  const pruneAuditWithFlags = useCallback((entries: AuditLog[], f: FeatureFlags) => {
    const retentionMs = getAuditRetentionMs(f);
    if (retentionMs === null) {
      // Lifetime storage: never purge logs based on age
      return entries;
    }
    const cutoff = Date.now() - retentionMs;
    return entries.filter((e) => new Date(e.timestamp).getTime() >= cutoff);
  }, []);

  const pruneAudit = useCallback(
    (entries: AuditLog[]) => {
      return pruneAuditWithFlags(entries, flagsRef.current);
    },
    [pruneAuditWithFlags]
  );

  // Purge stale logs once cloud snapshot arrives, then re-check hourly or upon policy changes
  const purgedRef = useRef(false);
  useEffect(() => {
    if (!cloudReady) return;
    const checkStale = () => {
      const retentionMs = getAuditRetentionMs(flagsRef.current);
      if (retentionMs === null) return;
      const cutoff = Date.now() - retentionMs;
      if (fullDataRef.current.audit.some((e) => new Date(e.timestamp).getTime() < cutoff)) {
        setDataRaw((prev) => {
          const next = { ...prev, audit: pruneAuditWithFlags(prev.audit, flagsRef.current) };
          saveLocalData(next);
          return next;
        });
      }
    };

    if (!purgedRef.current) {
      purgedRef.current = true;
      checkStale();
    } else {
      checkStale();
    }

    const t = window.setInterval(checkStale, 60 * 60 * 1000);
    return () => window.clearInterval(t);
  }, [cloudReady, pruneAuditWithFlags, flags.auditRetention30, flags.auditRetention60, flags.auditRetentionLifetime]);



  // Branch scope: overseers see all (or a focused branch); others only their own
  const scopeBranch = scopeBranchOf(currentUser, viewBranchId);

  // Pages read only their own branch's data
  const data = useMemo(() => scopeData(fullData, scopeBranch), [fullData, scopeBranch]);

  const syncDebounceRef = useRef<number | null>(null);
  const lastPushTimeRef = useRef<number>(0);

  const applyUpdate = useCallback((updater: (d: AppData) => AppData) => {
    setDataRaw((prevFull) => {
      const branchId = scopeBranchOf(currentUserRef.current, viewBranchRef.current);
      const scopedPrev = scopeData(prevFull, branchId);
      const scopedNext = updater(scopedPrev);
      const nextFull = mergeScoped(prevFull, scopedNext, branchId);
      saveLocalData(nextFull);
      fullDataRef.current = nextFull;

      if (supabase && isSupabaseConfigured()) {
        setCloudSyncing(true);
        if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = window.setTimeout(() => {
          lastPushTimeRef.current = Date.now();
          syncSupabaseData(fullDataRef.current)
            .then(() => {
              setCloudError("");
              setCloudSyncing(false);
            })
            .catch((err) => {
              setCloudError(friendlyCloudError(err));
              setCloudSyncing(false);
            });
        }, 500);
      }
      return nextFull;
    });
  }, []);

  const setData = useCallback((updater: (d: AppData) => AppData) => {
    applyUpdate(updater);
  }, [applyUpdate]);

  const buildBranchBackup = useCallback((branchId: string): BranchBackupFile => {
    return {
      kind: "guru-branch",
      version: 1,
      branchId,
      exportedAt: new Date().toISOString(),
      data: sliceForBranch(fullDataRef.current, branchId),
      payment: branchPaymentsRef.current[branchId],
      profile: branchProfilesRef.current[branchId],
    };
  }, []);

  const restoreBranchBackup = useCallback((
    branchId: string,
    incoming: AppData,
    extras?: { payment?: PaymentSettings; profile?: import("./types").StoreProfile }
  ) => {
    setDataRaw((prevFull) => {
      const nextFull = mergeBranchRestore(prevFull, incoming, branchId);
      saveLocalData(nextFull);
      fullDataRef.current = nextFull;
      if (supabase && isSupabaseConfigured()) {
        setCloudSyncing(true);
        lastPushTimeRef.current = Date.now();
        syncSupabaseData(nextFull)
          .then(() => {
            setCloudError("");
            setCloudSyncing(false);
          })
          .catch((err) => {
            setCloudError(friendlyCloudError(err));
            setCloudSyncing(false);
          });
      }
      return nextFull;
    });
    if (extras?.payment) {
      setBranchPayments((prev) => {
        const next = { ...prev, [branchId]: extras.payment as PaymentSettings };
        syncMetaToSupabase({ branchPayments: next });
        return next;
      });
    }
    if (extras?.profile) {
      setBranchProfiles((prev) => {
        const next = { ...prev, [branchId]: extras.profile as import("./types").StoreProfile };
        syncMetaToSupabase({ branchProfiles: next });
        return next;
      });
    }
  }, [syncMetaToSupabase]);

  const log = useCallback((action: string, details?: string) => {
    // Audit logging can be disabled from the developer Feature Controls (Master Switch)
    if (!flagsRef.current.auditEnabled) return;
    const entry: AuditLog = {
      id: "a_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      branchId: currentBranchRef.current?.id,
      user: currentUserRef.current?.username || "system",
      action,
      details,
      timestamp: new Date().toISOString(),
    };
    const maxEntries = flagsRef.current.auditRetentionLifetime ? 10000 : 2000;
    applyUpdate((prev) => ({ ...prev, audit: [entry, ...pruneAudit(prev.audit)].slice(0, maxEntries) }));
  }, [applyUpdate, pruneAudit]);

  const login = useCallback((username: string, password: string) => {
    const allUsers = fullDataRef.current.users;
    const user = allUsers.find((x) => x.username === username.trim());
    if (!user) return { ok: false, message: "User not found" };
    if (!user.active) return { ok: false, message: "Account is deactivated. Contact admin." };
    if (user.password !== password) return { ok: false, message: "Incorrect password" };

    sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
    setCurrentUser(user);

    if (user.role !== "developer" && user.role !== "superadmin") {
      const branch = user.branchId ? fullDataRef.current.branches.find((b) => b.id === user.branchId) : undefined;
      if (!branch) {
        sessionStorage.removeItem(SESSION_KEY);
        return { ok: false, message: "No branch is assigned to your account. Contact the Super Admin." };
      }
      setCurrentBranch(branch);
      sessionStorage.setItem(BRANCH_SESSION_KEY, JSON.stringify(branch));
    } else {
      setCurrentBranch(null);
      setViewBranchId(null);
      sessionStorage.removeItem(BRANCH_SESSION_KEY);
    }

    log("LOGIN", `${user.role} logged in`);
    return { ok: true };
  }, [log]);

  const logout = useCallback(() => {
    const user = currentUserRef.current;
    if (user) {
      applyUpdate((prev) => ({
        ...prev,
        audit: [{
          id: "a_" + Date.now(),
          branchId: currentBranchRef.current?.id,
          user: user.username,
          action: "LOGOUT",
          timestamp: new Date().toISOString(),
        }, ...prev.audit].slice(0, 1000),
      }));
    }
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(BRANCH_SESSION_KEY);
    setCurrentUser(null);
    setCurrentBranch(null);
    setViewBranchId(null);
  }, [applyUpdate]);

  useEffect(() => {
    let disposed = false;
    if (!supabase || !isSupabaseConfigured()) {
      setCloudReady(false);
      setCloudSyncing(false);
      setCloudError("");
      return;
    }

    const localSeed = initialData();

    async function initSupabase() {
      try {
        setCloudSyncing(true);
        const { data: rows, error } = await supabase!.from("agency_sync").select("id, data, updated_at");
        if (disposed) return;
        if (error) {
          setCloudError(friendlyCloudError(error));
          setCloudReady(false);
          setCloudSyncing(false);
          return;
        }

        if (!rows || rows.length === 0) {
          // Table exists and is accessible but empty -> seed initial records
          await syncSupabaseData(localSeed, {
            featureFlags: flagsRef.current,
            staffPlan: staffPlanRef.current,
            customLimits: customLimitsRef.current,
            branchPayments: branchPaymentsRef.current,
            branchProfiles: branchProfilesRef.current,
          });
          if (disposed) return;
          setCloudReady(true);
          setCloudError("");
          setCloudSyncing(false);
        } else {
          // Slices exist -> populate state
          const slices: Partial<Record<EntityKey, unknown[]>> = {};
          let meta: Record<string, unknown> | null = null;
          rows.forEach((r) => {
            for (const key of ENTITY_KEYS) {
              if (r.id === COLLECTIONS[key] && Array.isArray(r.data)) {
                slices[key] = r.data;
              }
            }
            if (r.id === COLLECTIONS.meta && r.data && typeof r.data === "object") {
              meta = r.data as Record<string, unknown>;
            }
          });

          const next = normalizeCloudData(slices, (meta?.counters as AppData["counters"]) || null);

          // Check if remote cloud rows contained legacy dummy records
          const hadDummyCloudData = rows.some((r) => {
            if (Array.isArray(r.data)) {
              return r.data.some((item: any) => item && typeof item === "object" && item.id && DUMMY_IDS.has(item.id));
            }
            return false;
          });

          // Reconcile non-dummy locally created records that aren't yet in cloud
          const reconciled: AppData = { ...next };
          let hasLocalAdditions = false;
          for (const key of ENTITY_KEYS) {
            const localItems = (localSeed[key] || []) as { id?: string }[];
            const cloudItems = (next[key] || []) as { id?: string }[];
            const cloudIds = new Set(cloudItems.map((i) => i.id));
            const newLocalItems = localItems.filter((i) => i.id && !cloudIds.has(i.id) && !DUMMY_IDS.has(i.id));
            if (newLocalItems.length > 0) {
              (reconciled[key] as unknown[]) = [...cloudItems, ...newLocalItems];
              hasLocalAdditions = true;
            }
          }

          setDataRaw(reconciled);
          saveLocalData(reconciled);
          fullDataRef.current = reconciled;

          if (meta) {
            if (meta.featureFlags) setFlags({ ...DEFAULT_FEATURE_FLAGS, ...(meta.featureFlags as Partial<FeatureFlags>) });
            if (isStaffPlanTier(meta.staffPlan as string)) {
              const t = parseStaffPlanTier(meta.staffPlan);
              setStaffPlanState(t);
              try { localStorage.setItem(STAFF_PLAN_KEY, String(t)); } catch {}
            }
            if (meta.customLimits) {
              const cl = normalizeCustomLimits(meta.customLimits);
              setCustomLimitsState(cl);
              try { localStorage.setItem(CUSTOM_LIMITS_KEY, JSON.stringify(cl)); } catch {}
            }
            if (meta.branchPayments) setBranchPayments(meta.branchPayments as Record<string, PaymentSettings>);
            if (meta.branchProfiles) setBranchProfiles(meta.branchProfiles as Record<string, import("./types").StoreProfile>);
          }

          // If cloud had dummy data or local had unsynced records, sync the sanitized dataset to Supabase immediately
          if (hadDummyCloudData || hasLocalAdditions) {
            void syncSupabaseData(reconciled, {
              featureFlags: flagsRef.current,
              staffPlan: staffPlanRef.current,
              customLimits: customLimitsRef.current,
              branchPayments: branchPaymentsRef.current,
              branchProfiles: branchProfilesRef.current,
            }).catch(() => {});
          }

          setCloudReady(true);
          setCloudError("");
          setCloudSyncing(false);
        }
      } catch (err) {
        if (!disposed) {
          setCloudError(friendlyCloudError(err));
          setCloudReady(false);
          setCloudSyncing(false);
        }
      }
    }

    void initSupabase();

    // Supabase Realtime Channel — instant background broadcast without page reload
    const channel = supabase
      .channel("agency_sync_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "agency_sync" },
        (payload) => {
          if (disposed) return;
          // Ignore echo if we pushed recently
          if (Date.now() - lastPushTimeRef.current < 2000) return;
          const row = payload.new as { id?: string; data?: unknown };
          if (!row || !row.id) return;

          if (row.id === COLLECTIONS.meta && row.data && typeof row.data === "object") {
            const meta = row.data as Record<string, unknown>;
            if (meta.featureFlags) setFlags({ ...DEFAULT_FEATURE_FLAGS, ...(meta.featureFlags as Partial<FeatureFlags>) });
            if (isStaffPlanTier(meta.staffPlan as string)) {
              const t = parseStaffPlanTier(meta.staffPlan);
              setStaffPlanState(t);
              try { localStorage.setItem(STAFF_PLAN_KEY, String(t)); } catch {}
            }
            if (meta.customLimits) {
              const cl = normalizeCustomLimits(meta.customLimits);
              setCustomLimitsState(cl);
              try { localStorage.setItem(CUSTOM_LIMITS_KEY, JSON.stringify(cl)); } catch {}
            }
            if (meta.branchPayments) setBranchPayments(meta.branchPayments as Record<string, PaymentSettings>);
            if (meta.branchProfiles) setBranchProfiles(meta.branchProfiles as Record<string, import("./types").StoreProfile>);
            return;
          }

          for (const key of ENTITY_KEYS) {
            if (row.id === COLLECTIONS[key] && Array.isArray(row.data)) {
              setDataRaw((prev) => {
                const cleanedData = cleanDummySlice(key, row.data as unknown[]);
                const updated = { ...prev, [key]: cleanedData };
                saveLocalData(updated);
                fullDataRef.current = updated;
                return updated;
              });
              break;
            }
          }
        }
      )
      .subscribe();

    return () => {
      disposed = true;
      if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    const latestUser = fullData.users.find((u) => u.id === currentUser.id || u.username === currentUser.username);
    if (!latestUser) return;

    if (!latestUser.active) {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(BRANCH_SESSION_KEY);
      setCurrentUser(null);
      setCurrentBranch(null);
      return;
    }

    if (stableStringify(latestUser) !== stableStringify(currentUser)) {
      setCurrentUser(latestUser);
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(latestUser));
    }

    if (latestUser.role !== "developer" && latestUser.role !== "superadmin") {
      const branch = latestUser.branchId ? fullData.branches.find((b) => b.id === latestUser.branchId) : undefined;
      if (!branch) {
        // Branch was removed or unassigned — force re-login
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(BRANCH_SESSION_KEY);
        setCurrentUser(null);
        setCurrentBranch(null);
        return;
      }
      if (!currentBranch || branch.id !== currentBranch.id || branch.name !== currentBranch.name || branch.code !== currentBranch.code) {
        setCurrentBranch(branch);
        sessionStorage.setItem(BRANCH_SESSION_KEY, JSON.stringify(branch));
      }
    } else if (currentBranch) {
      setCurrentBranch(null);
      sessionStorage.removeItem(BRANCH_SESSION_KEY);
    }
  }, [currentUser, currentBranch, fullData.users, fullData.branches]);

  // One-time cleanup: remove pre-seeded default logins and any legacy dummy data
  // so that only developer login exists and all dummy data is purged.
  useEffect(() => {
    if (localStorage.getItem("gp_cleaned_dummy_datas_v4")) return;
    localStorage.setItem("gp_cleaned_dummy_datas_v4", "1");
    const legacyDefaultIds = new Set(["u_super", "u_admin", "u_staff"]);
    const hasDummies =
      fullDataRef.current.medicines.some((m) => DUMMY_IDS.has(m.id)) ||
      fullDataRef.current.patients.some((p) => DUMMY_IDS.has(p.id)) ||
      fullDataRef.current.suppliers.some((s) => DUMMY_IDS.has(s.id)) ||
      fullDataRef.current.users.some((u) => legacyDefaultIds.has(u.id) || ["super", "staff123"].includes(u.username) || (u.username === "kumaran" && u.role === "admin" && u.id === "u_admin"));

    if (hasDummies) {
      setData((d) => ({
        ...d,
        medicines: d.medicines.filter((m) => !DUMMY_IDS.has(m.id)),
        patients: d.patients.filter((p) => !DUMMY_IDS.has(p.id)),
        suppliers: d.suppliers.filter((s) => !DUMMY_IDS.has(s.id)),
        users: d.users.filter(
          (u) =>
            u.role === "developer" ||
            (!legacyDefaultIds.has(u.id) &&
             !["super", "staff123"].includes(u.username) &&
             !(u.username === "kumaran" && u.role === "admin" && u.id === "u_admin"))
        ),
      }));
    }
  }, [setData]);

  // If active session belongs to a removed default user, logout back to developer login
  useEffect(() => {
    if (currentUser && currentUser.role !== "developer" && ["u_super", "u_admin", "u_staff"].includes(currentUser.id)) {
      logout();
    }
  }, [currentUser, logout]);

  // Manual on-demand synchronization with Supabase
  const syncNow = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured()) return;
    setCloudSyncing(true);
    try {
      lastPushTimeRef.current = Date.now();
      await syncSupabaseData(fullDataRef.current, {
        featureFlags: flagsRef.current,
        staffPlan: staffPlanRef.current,
        customLimits: customLimitsRef.current,
        branchPayments: branchPaymentsRef.current,
        branchProfiles: branchProfilesRef.current,
      });
      setCloudError("");
      setCloudSyncing(false);
      setCloudReady(true);
    } catch (err) {
      setCloudError(friendlyCloudError(err));
      setCloudSyncing(false);
    }
  }, []);

  const value = useMemo<StoreCtx>(() => ({
    data,
    setData,
    currentUser,
    currentBranch,
    viewBranchId,
    setViewBranchId: setViewBranchIdGuarded,
    flags,
    setFlag,
    setFlagsBatch,
    staffPlan,
    setStaffPlan,
    customLimits,
    setCustomLimits,
    payment,
    setPayment,
    branchPayments,
    setBranchPayment,
    branchProfiles,
    setBranchProfile,
    login,
    logout,
    log,
    cloudReady,
    cloudSyncing,
    cloudError,
    isCloudConfigured: Boolean(supabase && isSupabaseConfigured()),
    buildBranchBackup,
    restoreBranchBackup,
    syncNow,
  }), [data, setData, currentUser, currentBranch, viewBranchId, setViewBranchIdGuarded, flags, setFlag, setFlagsBatch, staffPlan, setStaffPlan, customLimits, setCustomLimits, payment, branchPayments, branchProfiles, login, logout, log, cloudReady, cloudSyncing, cloudError, buildBranchBackup, restoreBranchBackup, syncNow]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}

export function uid(prefix = "id") {
  return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
