import React, { useMemo, useState } from "react";
import { useStore, uid } from "../store/store";
import { Card, CardBody, Input, Textarea, Label, Button, Th, Td, Modal, EmptyState, Badge } from "../components/ui";
import { fmtCurrency, fmtDate } from "../utils/helpers";
import { sanitizeText, sanitizeMultilineText, sanitizePhone, isPlausiblePhone } from "../utils/security";
import type { Patient } from "../store/types";
import { Building2, Store, FileText, Phone, MapPin, CreditCard, ShieldCheck, Plus, Search, ExternalLink } from "lucide-react";

const Patients: React.FC = () => {
  const { data, setData, log } = useStore();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Patient | null>(null);
  const [edit, setEdit] = useState<Patient | null>(null);

  const [form, setForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    address: "",
    dlNumber: "",
    gstNumber: "",
    areaRoute: "",
    creditDays: 21,
    creditLimit: 100000,
    email: "",
    drugLicenseUrl: "",
    drugLicenseName: "",
  });

  const filtered = useMemo(() => {
    const ql = q.toLowerCase().trim();
    if (!ql) return data.patients;
    return data.patients.filter((p) => {
      return (
        p.name.toLowerCase().includes(ql) ||
        (p.contactPerson && p.contactPerson.toLowerCase().includes(ql)) ||
        (p.dlNumber && p.dlNumber.toLowerCase().includes(ql)) ||
        (p.gstNumber && p.gstNumber.toLowerCase().includes(ql)) ||
        (p.areaRoute && p.areaRoute.toLowerCase().includes(ql)) ||
        p.phone.includes(ql)
      );
    });
  }, [data.patients, q]);

  // Overall metrics across all retail clients
  const stats = useMemo(() => {
    const totalPharmacies = data.patients.length;
    let totalInvoiced = 0;
    let totalCreditDue = 0;

    data.invoices.forEach((inv) => {
      totalInvoiced += inv.total || 0;
      if (inv.paymentMethod === "credit" && inv.paymentStatus !== "paid") {
        totalCreditDue += inv.total || 0;
      }
    });

    return { totalPharmacies, totalInvoiced, totalCreditDue };
  }, [data.patients, data.invoices]);

  const openNew = () => {
    setEdit(null);
    setForm({
      name: "",
      contactPerson: "",
      phone: "",
      address: "",
      dlNumber: "",
      gstNumber: "",
      areaRoute: "",
      creditDays: 21,
      creditLimit: 100000,
      email: "",
      drugLicenseUrl: "",
      drugLicenseName: "",
    });
    setOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEdit(p);
    setForm({
      name: p.name,
      contactPerson: p.contactPerson || "",
      phone: p.phone,
      address: p.address || "",
      dlNumber: p.dlNumber || "",
      gstNumber: p.gstNumber || "",
      areaRoute: p.areaRoute || "",
      creditDays: p.creditDays ?? 21,
      creditLimit: p.creditLimit ?? 100000,
      email: p.email || "",
      drugLicenseUrl: p.drugLicenseUrl || p.prescriptionUrl || "",
      drugLicenseName: p.drugLicenseName || p.prescriptionName || "",
    });
    setOpen(true);
  };

  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const maxSide = 1400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error("Canvas unsupported"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not read image"));
      };
      img.src = url;
    });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      if (f.type.startsWith("image/")) {
        const compressed = await compressImage(f);
        if (compressed.length > 900 * 1024) {
          alert("Image is too large. Please use a smaller scan.");
          return;
        }
        setForm((prev) => ({ ...prev, drugLicenseUrl: compressed, drugLicenseName: f.name }));
      } else if (f.type === "application/pdf") {
        if (f.size > 500 * 1024) {
          alert("PDF too large for sync. Max 500KB — please upload a photo or smaller scan.");
          return;
        }
        const r = new FileReader();
        r.onload = () => setForm((prev) => ({ ...prev, drugLicenseUrl: r.result as string, drugLicenseName: sanitizeText(f.name, 80) }));
        r.readAsDataURL(f);
      } else {
        alert("Only image or PDF files are supported.");
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not read the file.");
    } finally {
      e.target.value = "";
    }
  };

  const save = () => {
    const name = sanitizeText(form.name, 100);
    const phone = sanitizePhone(form.phone);
    if (!name) {
      alert("Pharmacy / Medical Store Name is required");
      return;
    }
    if (!phone) {
      alert("Phone number is required");
      return;
    }
    if (!isPlausiblePhone(phone)) {
      alert("Enter a valid phone number (at least 7 digits)");
      return;
    }

    const payload: Partial<Patient> = {
      name,
      pharmacyName: name,
      contactPerson: sanitizeText(form.contactPerson, 80),
      phone,
      address: sanitizeMultilineText(form.address, 500),
      dlNumber: sanitizeText(form.dlNumber, 60),
      gstNumber: sanitizeText(form.gstNumber, 20).toUpperCase(),
      areaRoute: sanitizeText(form.areaRoute, 80),
      creditDays: Number(form.creditDays) || 0,
      creditLimit: Number(form.creditLimit) || 0,
      email: sanitizeText(form.email, 60),
      drugLicenseUrl: form.drugLicenseUrl,
      drugLicenseName: sanitizeText(form.drugLicenseName, 80),
      // keep legacy aliases for backward compatibility:
      prescriptionUrl: form.drugLicenseUrl,
      prescriptionName: sanitizeText(form.drugLicenseName, 80),
    };

    if (edit) {
      setData((d) => ({
        ...d,
        patients: d.patients.map((p) => (p.id === edit.id ? { ...p, ...payload } : p)),
      }));
      log("RETAILER_UPDATE", `Updated retail pharmacy: ${name}`);
    } else {
      const np: Patient = {
        id: uid("p"),
        createdAt: new Date().toISOString(),
        name,
        phone,
        ...payload,
      };
      setData((d) => ({ ...d, patients: [np, ...d.patients] }));
      log("RETAILER_CREATE", `Registered retail pharmacy: ${name}`);
    }
    setOpen(false);
  };

  const remove = (p: Patient) => {
    if (!confirm(`Delete retail pharmacy account for "${p.name}"?`)) return;
    setData((d) => ({ ...d, patients: d.patients.filter((x) => x.id !== p.id) }));
    log("RETAILER_DELETE", p.name);
  };

  const historyOf = (pid: string) => data.invoices.filter((i) => i.patientId === pid);

  const pharmacyDues = (pid: string) => {
    return historyOf(pid)
      .filter((i) => i.paymentMethod === "credit" && i.paymentStatus !== "paid")
      .reduce((sum, i) => sum + (i.total || 0), 0);
  };

  return (
    <div className="space-y-4">
      {/* Header and Summary stats */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Store className="w-6 h-6 text-red-600 dark:text-red-400" />
            <span>Retail Pharmacies (Chemist Accounts)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            B2B Client Master: Retail pharmacies, medical stores, hospital pharmacies &amp; chemists billed by this agency.
          </p>
        </div>
        <Button onClick={openNew} className="shrink-0">
          <Plus className="w-4 h-4 mr-1" /> Add Retail Pharmacy
        </Button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-red-100 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Retailers</div>
          <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 mt-1">{stats.totalPharmacies}</div>
          <div className="text-xs text-slate-500 mt-0.5">Registered pharmacy accounts</div>
        </div>
        <div className="rounded-xl border border-red-100 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Invoiced (B2B)</div>
          <div className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">{fmtCurrency(stats.totalInvoiced)}</div>
          <div className="text-xs text-slate-500 mt-0.5">All-time sales to retail stores</div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Credit Dues Outstanding</div>
          <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1">{fmtCurrency(stats.totalCreditDue)}</div>
          <div className="text-xs text-slate-500 mt-0.5">Pending credit payments from retailers</div>
        </div>
      </div>

      {/* Search card */}
      <Card>
        <CardBody className="p-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search by Pharmacy Name, Chemist Contact, Drug License (D.L. No), GSTIN, Route/Beat, or Phone..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </CardBody>
      </Card>

      {/* Main Table */}
      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-red-50/50 dark:bg-slate-800/80 border-b border-red-100 dark:border-slate-700 text-xs">
                <tr>
                  <Th>Retail Pharmacy</Th>
                  <Th>Drug License (D.L.)</Th>
                  <Th>GSTIN / Tax ID</Th>
                  <Th>Contact & Route</Th>
                  <Th>Credit Terms</Th>
                  <Th>Invoices</Th>
                  <Th>Outstanding Due</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100/60 dark:divide-slate-700 text-sm">
                {filtered.map((p) => {
                  const h = historyOf(p.id);
                  const due = pharmacyDues(p.id);
                  return (
                    <tr key={p.id} className="hover:bg-red-50/40 dark:hover:bg-red-950/20 transition-colors">
                      <Td>
                        <div className="font-semibold text-slate-800 dark:text-slate-100">{p.name}</div>
                        {p.contactPerson && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                            <span>Pharmacist: {p.contactPerson}</span>
                          </div>
                        )}
                      </Td>
                      <Td>
                        {p.dlNumber ? (
                          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            {p.dlNumber}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Not specified</span>
                        )}
                      </Td>
                      <Td>
                        {p.gstNumber ? (
                          <span className="font-mono text-xs text-slate-700 dark:text-slate-300 font-medium">
                            {p.gstNumber}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </Td>
                      <Td>
                        <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{p.phone}</span>
                        </div>
                        {p.areaRoute && (
                          <div className="text-[11px] text-red-600 dark:text-red-400 flex items-center gap-1 mt-0.5 truncate max-w-[160px]">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span>{p.areaRoute}</span>
                          </div>
                        )}
                      </Td>
                      <Td>
                        <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                          {p.creditDays ? `${p.creditDays} Days` : "Immediate / Cash"}
                        </div>
                        {p.creditLimit ? (
                          <div className="text-[10px] text-slate-400">
                            Limit: {fmtCurrency(p.creditLimit)}
                          </div>
                        ) : null}
                      </Td>
                      <Td>
                        <Badge tone="blue">{h.length} bills</Badge>
                      </Td>
                      <Td>
                        {due > 0 ? (
                          <span className="font-bold text-amber-600 dark:text-amber-400">
                            {fmtCurrency(due)}
                          </span>
                        ) : (
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                            Nil / Paid
                          </span>
                        )}
                      </Td>
                      <Td className="text-right space-x-1 whitespace-nowrap">
                        <Button size="sm" variant="secondary" onClick={() => setView(p)}>
                          Ledger
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(p)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => remove(p)} title="Delete Retailer">
                          🗑
                        </Button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <EmptyState message="No retail pharmacies found. Click '+ Add Retail Pharmacy' to create one." />
            )}
          </div>
        </CardBody>
      </Card>

      {/* Add / Edit Retail Pharmacy Modal */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={edit ? "Edit Retail Pharmacy Account" : "Register New Retail Pharmacy"}
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Pharmacy / Chemist Name *</Label>
              <Input
                placeholder="e.g. Apollo Pharmacy - Anna Nagar East"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Pharmacist / Owner Name</Label>
              <Input
                placeholder="e.g. R. Balaji (D.Pharm)"
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Drug License No. (20B / 21B) *</Label>
              <Input
                placeholder="e.g. 20/TN/1042/2021 & 21/TN/1042/2021"
                value={form.dlNumber}
                onChange={(e) => setForm({ ...form, dlNumber: e.target.value })}
              />
            </div>
            <div>
              <Label>GSTIN Number</Label>
              <Input
                placeholder="e.g. 33AABCA1234F1Z8"
                value={form.gstNumber}
                onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Phone / Mobile *</Label>
              <Input
                placeholder="e.g. 9841023456"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label>Email Address</Label>
              <Input
                type="email"
                placeholder="orders@retailpharmacy.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label>Registered Address &amp; Pincode</Label>
            <Textarea
              rows={2}
              placeholder={"12, 2nd Avenue, Anna Nagar East,\nChennai - 600102"}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label>Delivery Beat / Route</Label>
              <Input
                placeholder="e.g. Route 1 - Anna Nagar Beat"
                value={form.areaRoute}
                onChange={(e) => setForm({ ...form, areaRoute: e.target.value })}
              />
            </div>
            <div>
              <Label>Credit Period (Days)</Label>
              <Input
                type="number"
                placeholder="21"
                value={form.creditDays}
                onChange={(e) => setForm({ ...form, creditDays: parseInt(e.target.value) || 0 })}
              />
            </div>
            <div>
              <Label>Credit Limit (₹)</Label>
              <Input
                type="number"
                placeholder="100000"
                value={form.creditLimit}
                onChange={(e) => setForm({ ...form, creditLimit: parseInt(e.target.value) || 0 })}
              />
            </div>
          </div>

          {/* Drug License Document Upload */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 space-y-2">
            <Label>Drug License Certificate Scan / PDF (Optional)</Label>
            <input type="file" accept="image/*,.pdf" onChange={handleFile} className="text-xs" />
            {form.drugLicenseName && (
              <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                ✓ Attached: {form.drugLicenseName}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              Upload scanned D.L. 20B/21B copy for wholesale regulatory compliance. Max 500KB.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save}>
              Save Retail Pharmacy
            </Button>
          </div>
        </div>
      </Modal>

      {/* Retail Pharmacy Ledger / History Modal */}
      <Modal
        open={!!view}
        onClose={() => setView(null)}
        title={`Retailer Ledger: ${view?.name}`}
        size="lg"
      >
        {view && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-800/80 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
              <div>
                <div className="text-slate-400 font-semibold uppercase">Drug License</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{view.dlNumber || "—"}</div>
              </div>
              <div>
                <div className="text-slate-400 font-semibold uppercase">GSTIN</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{view.gstNumber || "—"}</div>
              </div>
              <div>
                <div className="text-slate-400 font-semibold uppercase">Route / Beat</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{view.areaRoute || "—"}</div>
              </div>
              <div>
                <div className="text-slate-400 font-semibold uppercase">Credit Terms</div>
                <div className="font-semibold text-red-600 dark:text-red-400 mt-0.5">{view.creditDays ?? 21} Days</div>
              </div>
              {view.address && (
                <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div className="text-slate-400 font-semibold uppercase">Registered Address</div>
                  <div className="font-medium text-slate-700 dark:text-slate-300 mt-0.5 whitespace-pre-line leading-relaxed">{view.address}</div>
                </div>
              )}
            </div>

            {/* Invoices List */}
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
              <div className="bg-red-50/50 dark:bg-slate-700 px-4 py-2 font-semibold text-xs text-red-950 dark:text-slate-200 border-b border-red-100 dark:border-slate-600">
                Invoices Billed to {view.name}
              </div>
              {historyOf(view.id).length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No invoices billed to this retail pharmacy yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-red-50/40 dark:bg-slate-800 border-b border-red-100 dark:border-slate-700">
                      <tr>
                        <Th>Invoice No</Th>
                        <Th>Date</Th>
                        <Th>Items</Th>
                        <Th>Payment Method</Th>
                        <Th>Due Date</Th>
                        <Th className="text-right">Total Amount</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                      {historyOf(view.id).map((inv) => (
                        <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <Td className="font-bold text-red-600 dark:text-red-400">{inv.number}</Td>
                          <Td>{fmtDate(inv.date)}</Td>
                          <Td>{inv.items.length} items</Td>
                          <Td>
                            <span className="uppercase font-semibold text-slate-700 dark:text-slate-300">
                              {inv.paymentMethod || "cash"}
                            </span>
                          </Td>
                          <Td>{inv.dueDate ? fmtDate(inv.dueDate) : "—"}</Td>
                          <Td className="text-right font-bold text-slate-800 dark:text-slate-100">
                            {fmtCurrency(inv.total)}
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Uploaded Drug License Document Viewer */}
            {(view.drugLicenseUrl || view.prescriptionUrl) && (
              <div className="p-3 border border-red-100 dark:border-slate-700 rounded-xl space-y-2 bg-red-50/20">
                <Label>Drug License Certificate Scan</Label>
                {view.drugLicenseUrl?.startsWith("data:image") ? (
                  <img
                    src={view.drugLicenseUrl}
                    alt="Drug License"
                    className="max-h-64 rounded-lg border object-contain"
                  />
                ) : (
                  <a
                    href={view.drugLicenseUrl || view.prescriptionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>View / Download Drug License PDF</span>
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default Patients;
