import React, { useMemo, useState, useEffect } from "react";
import { useStore, uid } from "../store/store";
import { FileDown, Minus, Plus, Gauge, Pencil, ShieldAlert, Loader2, CheckCircle2 } from "lucide-react";
import { Card, CardBody, Input, Label, Button, Th, Td, Modal, Badge, EmptyState, Select } from "../components/ui";
import { fmtCurrency, isExpired, daysToExpiry, downloadPDF, flashToast } from "../utils/helpers";
import type { Medicine } from "../store/types";
import { minStockOf } from "../store/types";
import { fetchNarcoticDrugsFromBackend, isNarcoticOrControlled } from "../services/inventoryService";

const empty = {
  name: "",
  company: "",
  pack: "",
  hsn: "3004",
  batch: "",
  purchasePrice: 0,
  sellingPrice: 0,
  ptr: 0,
  mrp: 0,
  stock: 0,
  supplier: "",
  expiry: "",
  mfgDate: "",
  gst: 12,
  narcotic: false,
  minStock: 10,
};

export type InventoryFilter = "all" | "out" | "low" | "expired" | "exp30" | "exp60" | "exp90" | "narcotic";

interface InventoryProps {
  initialFilter?: InventoryFilter | null;
  onConsumeFilter?: () => void;
}

const Inventory: React.FC<InventoryProps> = ({ initialFilter, onConsumeFilter }) => {
  const { data, setData, log, flags, currentBranch } = useStore();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<InventoryFilter>(initialFilter || "all");
  const [narcoticData, setNarcoticData] = useState<Medicine[] | null>(null);
  const [loadingNarcotics, setLoadingNarcotics] = useState(false);
  const [narcoticSource, setNarcoticSource] = useState<"backend_api" | "local_fallback" | null>(null);

  React.useEffect(() => {
    if (initialFilter) {
      setFilter(initialFilter);
      onConsumeFilter?.();
    }
  }, [initialFilter, onConsumeFilter]);

  // if a filter gets disabled remotely, fall back to "all"
  React.useEffect(() => {
    if (filter === "narcotic" && flags.filterNarcotic === false) setFilter("all");
    if (filter === "low" && !flags.filterLowStock) setFilter("all");
    if (filter === "exp30" && flags.filterExp30 === false) setFilter("all");
    if (filter === "exp60" && flags.filterExp60 === false) setFilter("all");
    if (filter === "exp90" && flags.filterExp90 === false) setFilter("all");
    if (filter === "expired" && !flags.filterExpired) setFilter("all");
  }, [filter, flags.filterNarcotic, flags.filterLowStock, flags.filterExp30, flags.filterExp60, flags.filterExp90, flags.filterExpired]);

  // When 'narcotic' filter is selected, fetch narcotic & controlled drugs from backend
  useEffect(() => {
    if (filter === "narcotic") {
      let isCancelled = false;
      setLoadingNarcotics(true);
      fetchNarcoticDrugsFromBackend(data.medicines, currentBranch?.id)
        .then((res) => {
          if (!isCancelled) {
            setNarcoticData(res.medicines);
            setNarcoticSource(res.source);
            setLoadingNarcotics(false);
          }
        })
        .catch((err) => {
          console.warn("[Inventory] Backend narcotic fetch fallback:", err);
          if (!isCancelled) {
            const fallback = data.medicines.filter((m) => isNarcoticOrControlled(m));
            setNarcoticData(fallback);
            setNarcoticSource("local_fallback");
            setLoadingNarcotics(false);
          }
        });

      return () => {
        isCancelled = true;
      };
    } else {
      setNarcoticData(null);
      setNarcoticSource(null);
    }
  }, [filter, data.medicines, currentBranch?.id]);

  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Medicine | null>(null);
  const [form, setForm] = useState<typeof empty>(empty);
  const [supplierQuery, setSupplierQuery] = useState("");
  const [supplierMenuOpen, setSupplierMenuOpen] = useState(false);

  const supplierMatches = useMemo(() => {
    const sq = supplierQuery.trim().toLowerCase();
    if (!sq) return data.suppliers;
    return data.suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(sq) ||
        (s.contact && s.contact.toLowerCase().includes(sq)) ||
        (s.gstNumber && s.gstNumber.toLowerCase().includes(sq))
    );
  }, [supplierQuery, data.suppliers]);

  const filtered = useMemo(() => {
    const ql = q.toLowerCase();
    const sourceList = filter === "narcotic" && narcoticData !== null ? narcoticData : data.medicines;

    return sourceList.filter((m) => {
      if (
        q &&
        !(
          m.name.toLowerCase().includes(ql) ||
          m.batch.toLowerCase().includes(ql) ||
          (m.company && m.company.toLowerCase().includes(ql)) ||
          (m.pack && m.pack.toLowerCase().includes(ql)) ||
          (m.hsn && m.hsn.toLowerCase().includes(ql))
        )
      )
        return false;
      if (filter === "narcotic") {
        return isNarcoticOrControlled(m);
      }
      if (filter === "out" && m.stock !== 0) return false;
      if (filter === "low" && !(m.stock > 0 && m.stock <= minStockOf(m))) return false;
      if (filter === "expired" && !isExpired(m.expiry)) return false;
      if (filter === "exp30") {
        const d = daysToExpiry(m.expiry);
        if (!(d >= 1 && d <= 30)) return false;
      }
      if (filter === "exp60") {
        const d = daysToExpiry(m.expiry);
        if (!(d >= 31 && d <= 60)) return false;
      }
      if (filter === "exp90") {
        const d = daysToExpiry(m.expiry);
        if (!(d >= 61 && d <= 90)) return false;
      }
      return true;
    });
  }, [data.medicines, q, filter, narcoticData]);

  const openNew = () => {
    setEdit(null);
    setForm(empty);
    setSupplierQuery("");
    setSupplierMenuOpen(false);
    setOpen(true);
  };

  const openEdit = (m: Medicine) => {
    setEdit(m);
    setForm({
      name: m.name || "",
      company: m.company || "",
      pack: m.pack || "",
      hsn: m.hsn || "3004",
      batch: m.batch || "",
      purchasePrice: m.purchasePrice || 0,
      sellingPrice: m.sellingPrice || m.ptr || 0,
      ptr: m.ptr || m.sellingPrice || 0,
      mrp: m.mrp || 0,
      stock: m.stock || 0,
      supplier: m.supplier || "",
      expiry: m.expiry || "",
      mfgDate: m.mfgDate || "",
      gst: m.gst ?? 12,
      narcotic: !!m.narcotic,
      minStock: minStockOf(m),
    });
    setSupplierQuery("");
    setSupplierMenuOpen(false);
    setOpen(true);
  };

  // When GRN Entry & Approvals is disabled, medicines must be added with full purchase details
  const grnOff = !flags.grnModule;

  /* quick-edit the low-stock threshold straight from the table */
  const setMinStock = (m: Medicine, v: number) => {
    const next = Math.max(0, Math.min(9999, Math.round(v)));
    setData((d) => ({ ...d, medicines: d.medicines.map((x) => (x.id === m.id ? { ...x, minStock: next } : x)) }));
    flashToast(`Min stock for ${m.name} set to ${next}`);
  };

  const today = new Date().toISOString().slice(0, 10);

  const save = () => {
    if (!form.name.trim()) {
      alert("Product name is required");
      return;
    }
    if (!form.supplier.trim()) {
      alert("Pharma Supplier / C&F is required. Please select an existing supplier from the list.");
      return;
    }
    const supplierExists = data.suppliers.some(
      (s) => s.name.trim().toLowerCase() === form.supplier.trim().toLowerCase()
    );
    if (!supplierExists) {
      alert("Selected supplier does not exist in the Suppliers list. New suppliers must be added through the 'Suppliers' section first.");
      return;
    }
    if (form.mfgDate && form.mfgDate > today) {
      alert("Manufacturing date cannot be in the future");
      return;
    }
    if (!edit && grnOff) {
      if (form.stock <= 0) return alert("Quantity must be greater than 0");
      if (!form.expiry) return alert("Expiry date is required");
      if (!form.mfgDate) return alert("Manufacturing date is required");
      if (form.purchasePrice <= 0) return alert("Cost / Buying price must be greater than 0");
      if ((form.ptr || form.sellingPrice) <= 0) return alert("PTR (Rate to Retailer) must be greater than 0");
    }

    const ptrRate = form.ptr > 0 ? form.ptr : form.sellingPrice;
    const sellingRate = form.sellingPrice > 0 ? form.sellingPrice : form.ptr;
    const payload = {
      ...form,
      name: form.name.trim(),
      company: form.company.trim(),
      pack: form.pack.trim(),
      hsn: form.hsn.trim() || "3004",
      batch: form.batch.trim(),
      ptr: ptrRate,
      sellingPrice: sellingRate,
      mrp: form.mrp || 0,
      stock: Number(form.stock) || 0,
      purchasePrice: Number(form.purchasePrice) || 0,
      gst: Number(form.gst) || 0,
    };

    if (edit) {
      setData((d) => ({ ...d, medicines: d.medicines.map((m) => (m.id === edit.id ? { ...m, ...payload } : m)) }));
      log("MEDICINE_UPDATE", `${payload.name} (${payload.batch})`);
    } else {
      const nm: Medicine = { id: uid("m"), ...payload };
      setData((d) => ({ ...d, medicines: [nm, ...d.medicines] }));
      log("MEDICINE_CREATE", `${payload.name} (${payload.batch})`);
    }
    setOpen(false);
  };

  const isPdfEnabled = useMemo(() => {
    if (filter === "narcotic") return flags.pdfFilterNarcotic !== false;
    if (filter === "low") return flags.pdfFilterLowStock !== false;
    if (filter === "exp30") return flags.pdfFilterExp30 !== false;
    if (filter === "exp60") return flags.pdfFilterExp60 !== false;
    if (filter === "exp90") return flags.pdfFilterExp90 !== false;
    if (filter === "expired") return flags.pdfFilterExpired !== false;
    return flags.pdfInventory !== false;
  }, [filter, flags.pdfFilterNarcotic, flags.pdfFilterLowStock, flags.pdfFilterExp30, flags.pdfFilterExp60, flags.pdfFilterExp90, flags.pdfFilterExpired, flags.pdfInventory]);

  const exportPDF = () => {
    if (!isPdfEnabled) return;
    const costValue = filtered.reduce((s, m) => s + m.stock * m.purchasePrice, 0);
    const ptrValue = filtered.reduce((s, m) => s + m.stock * (m.ptr || m.sellingPrice), 0);
    downloadPDF({
      filename: filter === "narcotic" ? `agency-narcotic-register-${Date.now()}.pdf` : `agency-stock-${Date.now()}.pdf`,
      title: filter === "narcotic" ? "Agency Narcotic & Controlled Substances Register (Schedule H / X)" : "Agency Stock & Price List (PTR / MRP)",
      subtitle: `${filtered.length} products · filter: ${filter === "narcotic" ? "Narcotic Drugs" : filter}`,
      columns: ["Product & Pack", "Company", "Batch", "HSN", "Stock", "Cost", "PTR Rate", "MRP", "GST%", "Expiry"],
      rows: filtered.map((m) => [
        `${m.name}${m.pack ? ` (${m.pack})` : ""}`,
        m.company || m.supplier || "—",
        m.batch || "—",
        m.hsn || "3004",
        m.stock,
        fmtCurrency(m.purchasePrice),
        fmtCurrency(m.ptr || m.sellingPrice),
        m.mrp ? fmtCurrency(m.mrp) : "—",
        `${m.gst}%`,
        m.expiry || "—",
      ]),
      footer: [
        { label: "Total Agency Stock Value (at Cost)", value: fmtCurrency(costValue) },
        { label: "Total Realizable Value (at PTR)", value: fmtCurrency(ptrValue) },
      ],
    });
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className={`grid grid-cols-1 ${isPdfEnabled ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-3`}>
          <Input placeholder="Search by name, company, pack, batch, HSN..." value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={filter} onChange={(e) => setFilter(e.target.value as InventoryFilter)}>
            <option value="all">All Agency Stock</option>
            {flags.filterNarcotic !== false && <option value="narcotic">Narcotic Drugs</option>}
            <option value="out">Out of stock</option>
            {flags.filterLowStock && <option value="low">Below Minimum Level</option>}
            {flags.filterExp30 !== false && <option value="exp30">Expiring 1–30 days</option>}
            {flags.filterExp60 !== false && <option value="exp60">Expiring 31–60 days</option>}
            {flags.filterExp90 !== false && <option value="exp90">Expiring 61–90 days</option>}
            {flags.filterExpired && <option value="expired">Expired Stock</option>}
          </Select>
          {isPdfEnabled && (
            <Button variant="secondary" onClick={exportPDF}><FileDown className="w-4 h-4" /> Download PDF Price List</Button>
          )}
          <Button onClick={openNew}>+ Add Product</Button>
        </CardBody>
      </Card>

      {filter === "narcotic" && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/30 text-xs">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span className="font-bold text-rose-900 dark:text-rose-200">
              Narcotic &amp; Controlled Substances Filter (Schedule H / X)
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              — {filtered.length} medicine{filtered.length === 1 ? "" : "s"} found
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            {loadingNarcotics ? (
              <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-medium">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Fetching from backend...
              </span>
            ) : narcoticSource === "backend_api" ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> Fetched from Backend API
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                ✓ Filter Active
              </span>
            )}
          </div>
        </div>
      )}

      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-red-50/50 dark:bg-slate-800 border-b border-red-100 dark:border-slate-700">
                <tr>
                  <Th>Product &amp; Pack</Th>
                  <Th>Company / Mfr</Th>
                  <Th>Batch &amp; HSN</Th>
                  <Th>Stock</Th>
                  <Th>Min Level</Th>
                  <Th>Cost</Th>
                  <Th className="text-red-700 font-bold">PTR (Rate)</Th>
                  <Th>MRP</Th>
                  <Th>GST</Th>
                  <Th>Expiry</Th>
                  <Th>Status</Th>
                  <Th></Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100/60 dark:divide-slate-700">
                {filtered.map((m) => {
                  const exp = isExpired(m.expiry);
                  const dte = daysToExpiry(m.expiry);
                  const ptrRate = m.ptr || m.sellingPrice || 0;
                  return (
                    <tr key={m.id} className="hover:bg-red-50/40 dark:hover:bg-red-950/20 transition-colors">
                      <Td>
                        <div className="font-semibold text-slate-900">{m.name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {m.pack && (
                            <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                              {m.pack}
                            </span>
                          )}
                          {m.narcotic && <Badge tone="red">SCHEDULE H / NARCOTIC</Badge>}
                        </div>
                      </Td>
                      <Td>
                        <div className="text-slate-800 font-medium">{m.company || m.supplier || "—"}</div>
                        {m.company && m.supplier && m.company !== m.supplier && (
                          <div className="text-[10px] text-slate-400">Via: {m.supplier}</div>
                        )}
                      </Td>
                      <Td>
                        <div className="font-mono font-medium text-slate-700">{m.batch || "—"}</div>
                        {m.hsn && <div className="text-[10px] text-slate-400 font-mono">HSN: {m.hsn}</div>}
                      </Td>
                      <Td className={m.stock <= minStockOf(m) ? "text-rose-600 font-bold text-sm" : "font-semibold text-slate-800 text-sm"}>
                        {m.stock}
                      </Td>
                      <Td>
                        <div className="inline-flex items-center gap-1 group/min">
                          <button
                            onClick={() => setMinStock(m, minStockOf(m) - (minStockOf(m) >= 50 ? 10 : 5))}
                            className="w-5 h-5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-rose-100 hover:text-rose-600 active:scale-90 transition-all"
                            title="Lower minimum"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className={`min-w-[2rem] text-center text-[11px] font-bold tabular-nums rounded px-1 py-0.5 border ${m.stock <= minStockOf(m) ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-slate-50 border-slate-200 text-slate-700"}`}>
                            {minStockOf(m)}
                          </span>
                          <button
                            onClick={() => setMinStock(m, minStockOf(m) + (minStockOf(m) >= 50 ? 10 : 5))}
                            className="w-5 h-5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-emerald-100 hover:text-emerald-600 active:scale-90 transition-all"
                            title="Raise minimum"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </Td>
                      <Td className="text-slate-600">{fmtCurrency(m.purchasePrice)}</Td>
                      <Td className="font-bold text-red-700 bg-red-50/50">{fmtCurrency(ptrRate)}</Td>
                      <Td className="text-slate-500">{m.mrp ? fmtCurrency(m.mrp) : "—"}</Td>
                      <Td>{m.gst}%</Td>
                      <Td>{m.expiry || <span className="text-slate-400">—</span>}</Td>
                      <Td>
                        {exp ? <Badge tone="red">EXPIRED</Badge> : dte <= 90 ? <Badge tone="amber">{dte}d</Badge> : <Badge tone="green">OK</Badge>}
                        {m.stock === 0 && <Badge tone="red">OUT</Badge>}
                        {m.stock > 0 && m.stock <= minStockOf(m) && <Badge tone="amber">LOW</Badge>}
                      </Td>
                      <Td>
                        <button
                          onClick={() => openEdit(m)}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                          title="Edit product, rates, pack & stock"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <EmptyState
                message={
                  filter === "narcotic"
                    ? loadingNarcotics
                      ? "Fetching narcotic & controlled drugs from backend..."
                      : "No narcotic or controlled substances found in inventory"
                    : "No medicines found in agency stock"
                }
              />
            )}
          </div>
        </CardBody>
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={edit ? "Edit Product / Rates" : "Add Agency Product"} size="lg">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="col-span-2">
            <Label>Product / Medicine Name *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Paracetamol 650mg" />
          </div>
          <div>
            <Label>Company / Manufacturer</Label>
            <Input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="e.g. Micro Labs / Cipla" />
          </div>
          <div>
            <Label>Pack Size</Label>
            <Input value={form.pack} onChange={(e) => setForm({ ...form, pack: e.target.value })} placeholder="e.g. 10x10, 100ml, Vial" />
          </div>

          <div>
            <Label>Batch Number</Label>
            <Input value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} placeholder="e.g. B24019" />
          </div>
          <div>
            <Label>HSN Code</Label>
            <Input value={form.hsn} onChange={(e) => setForm({ ...form, hsn: e.target.value })} placeholder="3004" />
          </div>
          <div>
            <Label>Stock (Packs / Units) *</Label>
            <Input type="number" min={0} value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} />
          </div>
          <div>
            <Label>Min Stock Alert</Label>
            <Input type="number" min={0} value={form.minStock} onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} />
          </div>

          <div>
            <Label>Mfg Date</Label>
            <Input type="date" max={today} value={form.mfgDate} onChange={(e) => setForm({ ...form, mfgDate: e.target.value })} />
          </div>
          <div>
            <Label>Expiry Date *</Label>
            <Input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} />
          </div>
          <div>
            <Label>Cost Price ₹ (Buying) *</Label>
            <Input type="number" step="0.01" min={0} value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })} />
          </div>
          <div>
            <Label>PTR (Price to Retailer) ₹ *</Label>
            <Input
              type="number"
              step="0.01"
              min={0}
              value={form.ptr || form.sellingPrice}
              onChange={(e) => setForm({ ...form, ptr: Number(e.target.value), sellingPrice: Number(e.target.value) })}
            />
          </div>

          <div>
            <Label>MRP ₹ (Max Retail Price)</Label>
            <Input type="number" step="0.01" min={0} value={form.mrp} onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) })} />
          </div>
          <div>
            <Label>GST % *</Label>
            <Select value={form.gst} onChange={(e) => setForm({ ...form, gst: Number(e.target.value) })}>
              <option value={0}>0% (Exempted)</option>
              <option value={5}>5%</option>
              <option value={12}>12%</option>
              <option value={18}>18%</option>
              <option value={28}>28%</option>
            </Select>
          </div>

          <div className="col-span-2 relative">
            <Label>Pharma Supplier / C&amp;F *</Label>
            {form.supplier ? (
              <div className="flex items-center justify-between p-2 rounded-lg border-2 border-red-400 bg-red-50 text-red-900 text-xs">
                <div className="min-w-0 pr-2">
                  <div className="font-semibold truncate">{form.supplier}</div>
                  <div className="text-[10px] text-red-600">Registered supplier / C&amp;F</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...form, supplier: "" });
                    setSupplierQuery("");
                    setSupplierMenuOpen(true);
                  }}
                  className="text-xs font-semibold px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition shadow-sm shrink-0"
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="relative">
                <Input
                  value={supplierQuery}
                  onChange={(e) => {
                    setSupplierQuery(e.target.value);
                    setSupplierMenuOpen(true);
                  }}
                  onFocus={() => setSupplierMenuOpen(true)}
                  placeholder={data.suppliers.length > 0 ? "Search registered supplier..." : "No suppliers found"}
                  autoComplete="off"
                />
                {supplierMenuOpen && (
                  <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                    {data.suppliers.length === 0 ? (
                      <div className="p-3 text-center text-xs text-rose-600 font-semibold">
                        No suppliers exist yet. Please add suppliers in the Suppliers section first.
                      </div>
                    ) : supplierMatches.length > 0 ? (
                      supplierMatches.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setForm({ ...form, supplier: s.name });
                            setSupplierQuery("");
                            setSupplierMenuOpen(false);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 hover:bg-red-50 text-left text-xs transition-colors border-b border-slate-100 last:border-0"
                        >
                          <div>
                            <div className="font-semibold text-slate-800">{s.name}</div>
                            {s.contact && <div className="text-[10px] text-slate-400">Contact: {s.contact}</div>}
                          </div>
                          {s.gstNumber && <span className="text-[10px] font-mono text-slate-400">{s.gstNumber}</span>}
                        </button>
                      ))
                    ) : (
                      <div className="p-3 text-center text-xs text-slate-500">
                        No supplier found matching "{supplierQuery}".
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="col-span-2 sm:col-span-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2">
            <input type="checkbox" id="narc" checked={form.narcotic} onChange={(e) => setForm({ ...form, narcotic: e.target.checked })} className="accent-rose-600 w-4 h-4" />
            <label htmlFor="narc" className="text-xs font-medium text-rose-700">Schedule H / H1 / Narcotic drug — retail pharmacy Drug License mandatory</label>
          </div>

          <div className="col-span-2 sm:col-span-4 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={save}>{edit ? "Save Changes" : "Add Product"}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default Inventory;
