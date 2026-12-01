import React, { useMemo, useRef, useState } from "react";
import { useStore, uid } from "../store/store";
import {
  Search,
  Phone,
  X,
  Building2,
  Store,
  Banknote,
  CreditCard,
  QrCode,
  UserPlus,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Upload,
  Calendar,
  DollarSign,
  Clock,
  Layers,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { Card, CardBody, Button, Input, Textarea, Label, Select, Badge, Th, Td, Modal } from "../components/ui";
import { fmtCurrency, fmtDate, isExpired, flashToast } from "../utils/helpers";
import type { Invoice, InvoiceItem, Medicine, Patient, PaymentMethod } from "../store/types";
import { minStockOf } from "../store/types";
import InvoicePrint from "../components/InvoicePrint";

const Billing: React.FC = () => {
  const { data, setData, currentUser, log, payment, branchPayments, currentBranch, flags } = useStore();
  const paymentCfg = branchPayments[currentBranch?.id || currentUser?.branchId || "br_main"] || payment || {};
  const isBranchDigitalEnabled = paymentCfg.digitalEnabled !== false;

  // Search & Cart states
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [warning, setWarning] = useState("");
  const [printInv, setPrintInv] = useState<Invoice | null>(null);

  // Retail Pharmacy (Customer) states
  const [retailerQuery, setRetailerQuery] = useState("");
  const [retailerMenuOpen, setRetailerMenuOpen] = useState(false);
  const [selectedRetailerId, setSelectedRetailerId] = useState<string | undefined>();
  const [retailerName, setRetailerName] = useState("");
  const [retailerPhone, setRetailerPhone] = useState("");
  const [retailerDl, setRetailerDl] = useState("");
  const [retailerGst, setRetailerGst] = useState("");
  const [retailerRoute, setRetailerRoute] = useState("");
  const [creditDays, setCreditDays] = useState<number>(21);

  // Modal to add new Retail Pharmacy inline
  const [showNewRetailer, setShowNewRetailer] = useState(false);
  const [nrForm, setNrForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    dlNumber: "",
    gstNumber: "",
    address: "",
    areaRoute: "",
    creditDays: 21,
  });

  // Wholesale Payment & Discount states
  const [payMethod, setPayMethod] = useState<PaymentMethod>("credit");
  const [refNumber, setRefNumber] = useState("");
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("percent");
  const [discountValue, setDiscountValue] = useState(0);

  const selectedRetailer = selectedRetailerId
    ? data.patients.find((p) => p.id === selectedRetailerId)
    : undefined;

  // Calculate Due Date based on credit days
  const dueDate = useMemo(() => {
    if (payMethod !== "credit") return undefined;
    const d = new Date();
    d.setDate(d.getDate() + (creditDays || 21));
    return d.toISOString().slice(0, 10);
  }, [payMethod, creditDays]);

  // Filter matching retail pharmacies
  const retailerMatches = useMemo(() => {
    const ql = retailerQuery.trim().toLowerCase();
    if (!ql) return data.patients.slice(0, 8);
    return data.patients
      .filter((p) => {
        return (
          p.name.toLowerCase().includes(ql) ||
          (p.contactPerson && p.contactPerson.toLowerCase().includes(ql)) ||
          (p.dlNumber && p.dlNumber.toLowerCase().includes(ql)) ||
          (p.gstNumber && p.gstNumber.toLowerCase().includes(ql)) ||
          (p.areaRoute && p.areaRoute.toLowerCase().includes(ql)) ||
          p.phone.includes(ql)
        );
      })
      .slice(0, 8);
  }, [retailerQuery, data.patients]);

  const selectRetailer = (p: Patient) => {
    setSelectedRetailerId(p.id);
    setRetailerName(p.name);
    setRetailerPhone(p.phone);
    setRetailerDl(p.dlNumber || "");
    setRetailerGst(p.gstNumber || "");
    setRetailerRoute(p.areaRoute || "");
    setCreditDays(p.creditDays ?? 21);
    setRetailerQuery("");
    setRetailerMenuOpen(false);
  };

  const clearRetailer = () => {
    setSelectedRetailerId(undefined);
    setRetailerName("");
    setRetailerPhone("");
    setRetailerDl("");
    setRetailerGst("");
    setRetailerRoute("");
    setCreditDays(21);
    setRetailerQuery("");
  };

  const saveNewRetailer = () => {
    const name = nrForm.name.trim();
    const phone = nrForm.phone.trim();
    if (!name) return flashToast("Retail pharmacy name is required", "warn");
    if (!phone) return flashToast("Phone number is required", "warn");

    const np: Patient = {
      id: uid("p"),
      name,
      pharmacyName: name,
      contactPerson: nrForm.contactPerson.trim(),
      phone,
      address: nrForm.address.trim() || undefined,
      dlNumber: nrForm.dlNumber.trim() || undefined,
      gstNumber: nrForm.gstNumber.trim().toUpperCase() || undefined,
      areaRoute: nrForm.areaRoute.trim() || undefined,
      creditDays: nrForm.creditDays || 21,
      createdAt: new Date().toISOString(),
    };

    setData((d) => ({ ...d, patients: [np, ...d.patients] }));
    log("RETAILER_CREATE", `${name} (from wholesale billing)`);
    selectRetailer(np);
    setShowNewRetailer(false);
    setNrForm({
      name: "",
      contactPerson: "",
      phone: "",
      dlNumber: "",
      gstNumber: "",
      address: "",
      areaRoute: "",
      creditDays: 21,
    });
    flashToast(`Retail pharmacy "${name}" added & selected`);
  };

  // Medicine product search
  const medicineMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return data.medicines
      .filter((m) => {
        return (
          m.name.toLowerCase().includes(q) ||
          m.batch.toLowerCase().includes(q) ||
          (m.supplier && m.supplier.toLowerCase().includes(q)) ||
          (m.company && m.company.toLowerCase().includes(q))
        );
      })
      .slice(0, 10);
  }, [search, data.medicines]);

  const addItem = (m: Medicine) => {
    setWarning("");
    if (isExpired(m.expiry)) {
      setWarning(`⛔ Cannot add ${m.name} — medicine batch is EXPIRED (${m.expiry})`);
      return;
    }
    if (m.stock <= 0) {
      setWarning(`⛔ ${m.name} is out of stock in agency warehouse`);
      return;
    }

    const existing = items.find((i) => i.medicineId === m.id);
    if (existing) {
      const required = existing.qty + 1 + (existing.freeQty || 0);
      if (required > m.stock) {
        setWarning(`⚠️ Only ${m.stock} units available for ${m.name}`);
        return;
      }
      setItems(items.map((i) => (i.medicineId === m.id ? { ...i, qty: i.qty + 1 } : i)));
    } else {
      setItems([
        ...items,
        {
          medicineId: m.id,
          name: m.name,
          batch: m.batch,
          qty: 1,
          freeQty: 0,
          price: m.ptr || m.sellingPrice,
          mrp: m.mrp || m.sellingPrice * 1.3,
          gst: m.gst || 12,
          hsn: m.hsn || "3004",
          pack: m.pack || "Pack",
          discountPct: 0,
          narcotic: !!m.narcotic,
        },
      ]);
    }
    setSearch("");
  };

  const updateItemField = (id: string, field: keyof InvoiceItem, val: number) => {
    const med = data.medicines.find((m) => m.id === id);
    if (!med) return;

    setItems((prev) =>
      prev.map((i) => {
        if (i.medicineId !== id) return i;
        const updated = { ...i, [field]: val };
        const totalReq = (field === "qty" ? val : i.qty) + (field === "freeQty" ? val : i.freeQty || 0);
        if (totalReq > med.stock) {
          setWarning(`⚠️ Total requested (${totalReq}) exceeds available stock (${med.stock}) for ${med.name}`);
        } else {
          setWarning("");
        }
        return updated;
      })
    );
  };

  const removeItem = (id: string) => setItems(items.filter((i) => i.medicineId !== id));

  // Wholesale totals calculation
  const totals = useMemo(() => {
    let subtotal = 0;
    let totalTax = 0;

    items.forEach((i) => {
      const lineGross = i.qty * i.price;
      const lineDisc = i.discountPct ? (lineGross * i.discountPct) / 100 : 0;
      const lineTaxable = Math.max(0, lineGross - lineDisc);
      const lineTax = (lineTaxable * (i.gst || 12)) / 100;
      subtotal += lineGross;
      totalTax += lineTax;
    });

    const grandBeforeDisc = subtotal + totalTax;
    const invDiscount =
      discountType === "percent"
        ? (grandBeforeDisc * discountValue) / 100
        : Math.min(grandBeforeDisc, discountValue);

    const total = Math.max(0, grandBeforeDisc - invDiscount);

    return {
      subtotal,
      taxAmount: totalTax,
      grandBeforeDisc,
      discount: invDiscount,
      total: Math.round(total * 100) / 100,
    };
  }, [items, discountType, discountValue]);

  const generateBill = () => {
    if (items.length === 0) {
      setWarning("Add at least one medicine item to generate the invoice.");
      return;
    }
    if (!retailerName.trim()) {
      setWarning("Please select or enter the Retail Pharmacy (Buyer) being billed.");
      return;
    }

    // Check stock availability
    for (const it of items) {
      const med = data.medicines.find((m) => m.id === it.medicineId);
      if (med) {
        const totalNeeded = it.qty + (it.freeQty || 0);
        if (totalNeeded > med.stock) {
          setWarning(`Insufficient stock for ${it.name}. Needed: ${totalNeeded}, Stock: ${med.stock}`);
          return;
        }
      }
    }

    const newCounter = data.counters.invoice + 1;
    const inv: Invoice = {
      id: uid("inv"),
      number: "W-INV-" + newCounter,
      patientId: selectedRetailerId,
      patientName: retailerName.trim(),
      pharmacyName: retailerName.trim(),
      patientPhone: retailerPhone.trim() || undefined,
      dlNumber: retailerDl.trim() || undefined,
      gstNumber: retailerGst.trim() || undefined,
      areaRoute: retailerRoute.trim() || undefined,
      creditDays: payMethod === "credit" ? creditDays : undefined,
      dueDate: payMethod === "credit" ? dueDate : undefined,
      paymentMethod: payMethod,
      paymentStatus: payMethod === "credit" ? "credit_pending" : "paid",
      posRef: refNumber.trim() || undefined,
      items,
      subtotal: totals.subtotal,
      discount: totals.discount,
      discountType,
      discountValue,
      taxAmount: totals.taxAmount,
      total: totals.total,
      date: new Date().toISOString(),
      createdBy: currentUser?.username || "agency_staff",
    };

    setData((d) => {
      // Deduct stock (both billed qty and free scheme qty)
      const meds = d.medicines.map((m) => {
        const it = items.find((i) => i.medicineId === m.id);
        if (it) {
          const totalDeduct = it.qty + (it.freeQty || 0);
          return { ...m, stock: Math.max(0, m.stock - totalDeduct) };
        }
        return m;
      });

      // If new retailer, persist
      let patients = d.patients;
      if (!selectedRetailerId && retailerName.trim()) {
        const nr: Patient = {
          id: uid("p"),
          name: retailerName.trim(),
          pharmacyName: retailerName.trim(),
          phone: retailerPhone.trim() || "0000000000",
          dlNumber: retailerDl.trim() || undefined,
          gstNumber: retailerGst.trim() || undefined,
          areaRoute: retailerRoute.trim() || undefined,
          creditDays: creditDays || 21,
          createdAt: new Date().toISOString(),
        };
        patients = [nr, ...patients];
        inv.patientId = nr.id;
      }

      return {
        ...d,
        medicines: meds,
        invoices: [inv, ...d.invoices],
        patients,
        counters: { ...d.counters, invoice: newCounter },
      };
    });

    log("WHOLESALE_INVOICE", `Generated Wholesale B2B Invoice ${inv.number} for ${inv.patientName} (${fmtCurrency(inv.total)})`);
    flashToast(`✓ Wholesale Invoice ${inv.number} generated successfully!`);
    setPrintInv(inv);
    setItems([]);
    clearRetailer();
    setDiscountValue(0);
    setRefNumber("");
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Building2 className="w-6 h-6 text-red-600 dark:text-red-400" />
            <span>Wholesale Billing (Sales to Retail Pharmacies)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Issue B2B Wholesale Tax Invoices to retail chemist shops with PTR wholesale rates, free bonus scheme units, and credit limits.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column (8 cols): Product Search & Wholesale Cart */}
        <div className="lg:col-span-8 space-y-4">
          {/* Medicine Search Card */}
          <Card>
            <CardBody className="p-4 space-y-2">
              <Label className="text-xs uppercase font-bold text-slate-600 dark:text-slate-300">
                1. Add Product from Agency Warehouse Stock
              </Label>
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <Input
                  className="pl-9"
                  placeholder="Search by Medicine Name, Manufacturer (GSK, Alkem...), or Batch..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {search.trim() && (
                <div className="mt-2 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden shadow-lg bg-white dark:bg-slate-800 max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                  {medicineMatches.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No matching medicine found in agency inventory.
                    </div>
                  ) : (
                    medicineMatches.map((m) => {
                      const exp = isExpired(m.expiry);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => addItem(m)}
                          className="w-full text-left p-3 hover:bg-red-50 dark:hover:bg-slate-700/60 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div>
                            <div className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-2">
                              <span>{m.name}</span>
                              {m.pack && <span className="text-xs font-normal text-slate-500">({m.pack})</span>}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Batch: <b className="font-mono text-slate-700 dark:text-slate-300">{m.batch}</b> · Exp: {m.expiry} · Mfr: {m.company || m.supplier}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-sm text-red-700 dark:text-red-400 font-mono">
                              PTR: {fmtCurrency(m.ptr || m.sellingPrice)}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Stock: <b className={m.stock > 10 ? "text-emerald-600" : "text-amber-600"}>{m.stock}</b> packs
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}

              {warning && (
                <div className="text-xs font-semibold p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{warning}</span>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Wholesale Cart Table */}
          <Card>
            <CardBody className="p-0">
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700 flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                  Wholesale Line Items ({items.length})
                </span>
                {items.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setItems([])} className="text-xs text-rose-600">
                    Clear Cart
                  </Button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                    <tr>
                      <Th>Product & Batch</Th>
                      <Th className="text-center w-20">Billed Qty</Th>
                      <Th className="text-center w-20">Free Scheme</Th>
                      <Th className="text-right w-24">PTR Rate (₹)</Th>
                      <Th className="text-right w-20">MRP (₹)</Th>
                      <Th className="text-center w-16">Disc %</Th>
                      <Th className="text-center w-14">GST</Th>
                      <Th className="text-right w-24">Line Total</Th>
                      <Th className="w-8"></Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {items.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-12 text-slate-400">
                          Cart is empty. Search and add products from agency stock above.
                        </td>
                      </tr>
                    ) : (
                      items.map((it) => {
                        const med = data.medicines.find((m) => m.id === it.medicineId);
                        const stockLeft = (med?.stock || 0) - (it.qty + (it.freeQty || 0));
                        const lineGross = it.qty * it.price;
                        const lineDisc = it.discountPct ? (lineGross * it.discountPct) / 100 : 0;
                        const lineTaxable = lineGross - lineDisc;
                        const lineTotal = lineTaxable + (lineTaxable * (it.gst || 12)) / 100;

                        return (
                          <tr key={it.medicineId} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                            <Td>
                              <div className="font-bold text-slate-800 dark:text-slate-200">{it.name}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Batch: {it.batch} · Avail: {med?.stock || 0} (rem: {stockLeft})
                              </div>
                            </Td>
                            <Td className="text-center">
                              <input
                                type="number"
                                min={1}
                                value={it.qty}
                                onChange={(e) => updateItemField(it.medicineId, "qty", parseInt(e.target.value) || 0)}
                                className="w-16 px-1.5 py-1 text-center font-bold text-slate-900 border rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700"
                              />
                            </Td>
                            <Td className="text-center">
                              <input
                                type="number"
                                min={0}
                                value={it.freeQty || 0}
                                onChange={(e) => updateItemField(it.medicineId, "freeQty", parseInt(e.target.value) || 0)}
                                className="w-14 px-1 py-1 text-center font-semibold text-emerald-700 border rounded border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40"
                                title="Free / Bonus scheme units (e.g. 10+1 free)"
                              />
                            </Td>
                            <Td className="text-right">
                              <input
                                type="number"
                                step="0.01"
                                value={it.price}
                                onChange={(e) => updateItemField(it.medicineId, "price", parseFloat(e.target.value) || 0)}
                                className="w-20 px-1 py-1 text-right font-mono font-semibold text-slate-800 border rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700"
                              />
                            </Td>
                            <Td className="text-right font-mono text-slate-500">
                              {fmtCurrency(it.mrp || it.price * 1.3).replace("₹", "")}
                            </Td>
                            <Td className="text-center">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={it.discountPct || 0}
                                onChange={(e) => updateItemField(it.medicineId, "discountPct", parseFloat(e.target.value) || 0)}
                                className="w-14 px-1 py-1 text-center font-mono text-slate-700 border rounded border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700"
                              />
                            </Td>
                            <Td className="text-center font-mono text-slate-600">
                              {it.gst}%
                            </Td>
                            <Td className="text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                              {fmtCurrency(lineTotal)}
                            </Td>
                            <Td className="text-center">
                              <button
                                type="button"
                                onClick={() => removeItem(it.medicineId)}
                                className="text-rose-500 hover:text-rose-700 text-base"
                                title="Remove line item"
                              >
                                ×
                              </button>
                            </Td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Right Column (4 cols): Retailer Selection, Credit Terms & Bill Generation */}
        <div className="lg:col-span-4 space-y-4">
          {/* Retail Pharmacy (Customer) Card */}
          <Card>
            <CardBody className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs uppercase font-bold text-slate-700 dark:text-slate-200">
                  2. Bill To (Retail Pharmacy)
                </Label>
                <Button
                  size="sm"
                  variant="secondary"
                  className="text-xs py-1"
                  onClick={() => setShowNewRetailer(true)}
                >
                  <UserPlus className="w-3.5 h-3.5 mr-1" /> New Store
                </Button>
              </div>

              {/* Retailer Search Autocomplete */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  className="pl-8 text-xs"
                  placeholder="Select Retail Pharmacy / Chemist..."
                  value={retailerQuery}
                  onChange={(e) => {
                    setRetailerQuery(e.target.value);
                    setRetailerMenuOpen(true);
                  }}
                  onFocus={() => setRetailerMenuOpen(true)}
                />

                {retailerMenuOpen && (
                  <div className="absolute z-20 mt-1 w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700">
                    {retailerMatches.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => selectRetailer(p)}
                        className="w-full text-left p-2.5 hover:bg-red-50 dark:hover:bg-slate-700/60 transition-colors"
                      >
                        <div className="font-bold text-xs text-slate-900 dark:text-slate-100">{p.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between mt-0.5">
                          <span>DL: {p.dlNumber || "—"}</span>
                          <span>{p.areaRoute || p.phone}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Selected Retail Pharmacy Card */}
              {selectedRetailer ? (
                <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50/60 dark:bg-red-950/20 p-3 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                        {selectedRetailer.name}
                      </span>
                      {selectedRetailer.contactPerson && (
                        <div className="text-slate-600 dark:text-slate-400 text-[11px]">
                          Attn: {selectedRetailer.contactPerson} · {selectedRetailer.phone}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={clearRetailer}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="pt-1 border-t border-red-100 dark:border-red-900/60 space-y-0.5 text-[11px]">
                    <div>
                      <span className="text-slate-500 font-semibold">Retail D.L. No:</span>{" "}
                      <b className="font-mono text-emerald-700 dark:text-emerald-400">
                        {selectedRetailer.dlNumber || "20/TN/VALID"}
                      </b>
                    </div>
                    <div>
                      <span className="text-slate-500 font-semibold">GSTIN:</span>{" "}
                      <b className="font-mono">{selectedRetailer.gstNumber || "Unregistered"}</b>
                    </div>
                    {selectedRetailer.areaRoute && (
                      <div>
                        <span className="text-slate-500 font-semibold">Beat / Route:</span>{" "}
                        <span>{selectedRetailer.areaRoute}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1 font-semibold text-red-800 dark:text-red-300">
                      <span>Credit Allowed: {selectedRetailer.creditDays || 21} Days</span>
                      {selectedRetailer.creditLimit ? (
                        <span>Limit: {fmtCurrency(selectedRetailer.creditLimit)}</span>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div>
                    <Label>Or Quick Bill Pharmacy Name *</Label>
                    <Input
                      className="text-xs"
                      placeholder="e.g. Sri Balaji Medicals"
                      value={retailerName}
                      onChange={(e) => setRetailerName(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label>Retailer D.L. No</Label>
                      <Input
                        className="text-xs font-mono"
                        placeholder="20/TN/..."
                        value={retailerDl}
                        onChange={(e) => setRetailerDl(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label>Retailer GSTIN</Label>
                      <Input
                        className="text-xs font-mono"
                        placeholder="33AA..."
                        value={retailerGst}
                        onChange={(e) => setRetailerGst(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>

          {/* Wholesale Payment Terms Card */}
          <Card>
            <CardBody className="p-4 space-y-3">
              <Label className="text-xs uppercase font-bold text-slate-700 dark:text-slate-200">
                3. Wholesale Payment Terms
              </Label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPayMethod("credit")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    payMethod === "credit"
                      ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600"
                  }`}
                >
                  <Clock className="w-4 h-4" /> Credit ({creditDays}d)
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod("cash")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    payMethod === "cash"
                      ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600"
                  }`}
                >
                  <Banknote className="w-4 h-4" /> Immediate Cash
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod("bank")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    payMethod === "bank"
                      ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600"
                  }`}
                >
                  <Building2 className="w-4 h-4" /> Bank / NEFT / Cheque
                </button>
                <button
                  type="button"
                  onClick={() => setPayMethod("upi")}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    payMethod === "upi"
                      ? "border-red-500 bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600"
                  }`}
                >
                  <QrCode className="w-4 h-4" /> UPI / QR
                </button>
              </div>

              {payMethod === "credit" && (
                <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-amber-800 dark:text-amber-200">
                    <span>B2B Credit Due Date:</span>
                    <span className="font-mono text-sm">{dueDate}</span>
                  </div>
                  <div className="text-[11px] text-amber-700 dark:text-amber-300">
                    Payment terms: {creditDays} days from invoice date. Added to retailer's credit ledger.
                  </div>
                </div>
              )}

              {payMethod === "bank" && (
                <div>
                  <Label>Cheque / UTR / Transaction Ref</Label>
                  <Input
                    className="text-xs font-mono"
                    placeholder="e.g. CHQ-991204 or UTR12345678"
                    value={refNumber}
                    onChange={(e) => setRefNumber(e.target.value)}
                  />
                </div>
              )}
            </CardBody>
          </Card>

          {/* Totals & Generate Invoice Card */}
          <Card>
            <CardBody className="p-4 space-y-3">
              <div className="font-bold text-sm text-slate-800 dark:text-slate-100">
                Invoice Summary
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Gross Value (PTR):</span>
                  <span className="font-mono font-semibold">{fmtCurrency(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-slate-400">
                  <span>Total GST (CGST+SGST):</span>
                  <span className="font-mono font-semibold">{fmtCurrency(totals.taxAmount)}</span>
                </div>

                {/* Overall Discount */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">Trade Discount:</span>
                  <div className="flex items-center gap-1">
                    <select
                      className="text-xs border rounded p-1 dark:bg-slate-700"
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as "fixed" | "percent")}
                    >
                      <option value="percent">%</option>
                      <option value="fixed">₹</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      className="w-16 text-right text-xs border rounded p-1 dark:bg-slate-700"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>
                {totals.discount > 0 && (
                  <div className="flex justify-between text-rose-600 text-xs">
                    <span>Discount Amount:</span>
                    <span className="font-mono">- {fmtCurrency(totals.discount)}</span>
                  </div>
                )}

                <div className="pt-2 border-t-2 border-slate-800 dark:border-slate-200 flex justify-between text-base font-black text-red-900 dark:text-red-300">
                  <span>Net Payable:</span>
                  <span className="font-mono">{fmtCurrency(totals.total)}</span>
                </div>
              </div>

              <Button
                type="button"
                className="w-full py-2.5 font-bold text-sm mt-2"
                onClick={generateBill}
                disabled={items.length === 0}
              >
                <FileText className="w-4 h-4 mr-1.5" /> Generate Wholesale Invoice
              </Button>
            </CardBody>
          </Card>
        </div>
      </div>

      {/* Inline Modal: Add New Retail Pharmacy */}
      <Modal
        open={showNewRetailer}
        onClose={() => setShowNewRetailer(false)}
        title="Register New Retail Pharmacy Store"
        size="md"
      >
        <div className="space-y-3 text-xs">
          <div>
            <Label>Pharmacy / Chemist Shop Name *</Label>
            <Input
              placeholder="e.g. Sri Balaji Medicals"
              value={nrForm.name}
              onChange={(e) => setNrForm({ ...nrForm, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Pharmacist / Contact Person</Label>
              <Input
                placeholder="e.g. S. Murugan"
                value={nrForm.contactPerson}
                onChange={(e) => setNrForm({ ...nrForm, contactPerson: e.target.value })}
              />
            </div>
            <div>
              <Label>Phone / Mobile *</Label>
              <Input
                placeholder="e.g. 9841098765"
                value={nrForm.phone}
                onChange={(e) => setNrForm({ ...nrForm, phone: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Drug License No. (20B / 21B)</Label>
              <Input
                placeholder="20/TN/..."
                value={nrForm.dlNumber}
                onChange={(e) => setNrForm({ ...nrForm, dlNumber: e.target.value })}
              />
            </div>
            <div>
              <Label>GSTIN Number</Label>
              <Input
                placeholder="33AAAA..."
                value={nrForm.gstNumber}
                onChange={(e) => setNrForm({ ...nrForm, gstNumber: e.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Registered Address / Shop Address</Label>
            <Textarea
              rows={2}
              placeholder={"45, Market Road,\nT. Nagar, Chennai"}
              value={nrForm.address}
              onChange={(e) => setNrForm({ ...nrForm, address: e.target.value })}
              className="resize-y"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Delivery Beat / Route</Label>
              <Input
                placeholder="Route 2 - T. Nagar"
                value={nrForm.areaRoute}
                onChange={(e) => setNrForm({ ...nrForm, areaRoute: e.target.value })}
              />
            </div>
            <div>
              <Label>Credit Limit Days</Label>
              <Input
                type="number"
                value={nrForm.creditDays}
                onChange={(e) => setNrForm({ ...nrForm, creditDays: parseInt(e.target.value) || 21 })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t">
            <Button variant="secondary" size="sm" onClick={() => setShowNewRetailer(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={saveNewRetailer}>
              Save & Select Retailer
            </Button>
          </div>
        </div>
      </Modal>

      {/* Invoice Print Modal */}
      {printInv && (
        <InvoicePrint invoice={printInv} onClose={() => setPrintInv(null)} />
      )}
    </div>
  );
};

export default Billing;
