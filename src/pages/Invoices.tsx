import React, { useEffect, useMemo, useState } from "react";
import { useStore } from "../store/store";
import { FileDown, Search, Building2, Store } from "lucide-react";
import { Card, CardBody, Input, Th, Td, Button, EmptyState, Badge } from "../components/ui";
import { fmtCurrency, fmtDate, fmtDateTime, downloadPDF } from "../utils/helpers";
import type { Invoice } from "../store/types";
import InvoicePrint from "../components/InvoicePrint";

const Invoices: React.FC<{ focusId?: string | null; onConsumeFocus?: () => void }> = ({ focusId, onConsumeFocus }) => {
  const { data, flags } = useStore();
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [payFilter, setPayFilter] = useState<string>("all");
  const [view, setView] = useState<Invoice | null>(null);

  // Deep link: open a specific invoice when navigated from dashboard
  useEffect(() => {
    if (!focusId) return;
    const target = data.invoices.find((i) => i.id === focusId);
    if (target) setView(target);
    onConsumeFocus?.();
  }, [focusId, data.invoices, onConsumeFocus]);

  const filtered = useMemo(() => {
    const ql = q.toLowerCase().trim();
    return data.invoices.filter((i) => {
      if (
        ql &&
        !(
          i.number.toLowerCase().includes(ql) ||
          i.patientName.toLowerCase().includes(ql) ||
          (i.dlNumber && i.dlNumber.toLowerCase().includes(ql)) ||
          (i.areaRoute && i.areaRoute.toLowerCase().includes(ql))
        )
      ) {
        return false;
      }
      if (from && i.date.slice(0, 10) < from) return false;
      if (to && i.date.slice(0, 10) > to) return false;
      if (payFilter !== "all") {
        if (payFilter === "credit" && i.paymentMethod !== "credit") return false;
        if (payFilter === "cash" && i.paymentMethod !== "cash") return false;
        if (payFilter === "bank" && i.paymentMethod !== "bank") return false;
      }
      return true;
    });
  }, [data.invoices, q, from, to, payFilter]);

  const exportPDF = () => {
    const totals = filtered.reduce(
      (s, i) => ({ total: s.total + i.total, tax: s.tax + i.taxAmount }),
      { total: 0, tax: 0 }
    );
    downloadPDF({
      filename: `wholesale-sales-register-${Date.now()}.pdf`,
      title: "Wholesale B2B Sales Register",
      subtitle: `${filtered.length} invoice(s) billed to retail pharmacies${from ? ` from ${from}` : ""}${to ? ` to ${to}` : ""}`,
      columns: [
        "Invoice",
        "Date",
        "Retail Pharmacy",
        "DL No",
        "Items",
        "Payment",
        "Due Date",
        "Tax",
        "Total (₹)",
        "Billed By",
      ],
      rows: filtered.map((i) => [
        i.number,
        fmtDate(i.date),
        i.patientName,
        i.dlNumber || "—",
        i.items.length,
        (i.paymentMethod || "cash").toUpperCase(),
        i.dueDate ? fmtDate(i.dueDate) : "—",
        fmtCurrency(i.taxAmount),
        fmtCurrency(i.total),
        i.createdBy,
      ]),
      footer: [
        { label: "Total Sales", value: fmtCurrency(totals.total) },
        { label: "Total GST", value: fmtCurrency(totals.tax) },
      ],
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Store className="w-6 h-6 text-red-600 dark:text-red-400" />
            <span>Wholesale Sale Invoices (B2B Register)</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Log of all B2B wholesale tax invoices billed to retail pharmacies and chemist accounts.
          </p>
        </div>
      </div>

      {/* Filters Card */}
      <Card>
        <CardBody className="grid grid-cols-1 sm:grid-cols-5 gap-3 p-3">
          <div className="sm:col-span-2">
            <Input
              placeholder="Search by invoice no, retail pharmacy, DL no, or beat..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="From Date" />
          </div>
          <div>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="To Date" />
          </div>
          <div className="flex gap-2">
            <select
              className="w-full text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 p-2"
              value={payFilter}
              onChange={(e) => setPayFilter(e.target.value)}
            >
              <option value="all">All Terms</option>
              <option value="credit">Credit Only</option>
              <option value="cash">Cash Only</option>
              <option value="bank">Bank / Cheque</option>
            </select>
            {flags.pdfInvoices && (
              <Button variant="secondary" onClick={exportPDF} title="Export Sales Register PDF">
                <FileDown className="w-4 h-4" />
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {/* Table */}
      <Card>
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-red-50/50 dark:bg-slate-800/80 border-b border-red-100 dark:border-slate-700">
                <tr>
                  <Th>Invoice No</Th>
                  <Th>Date</Th>
                  <Th>Retail Pharmacy (Buyer)</Th>
                  <Th>D.L. No</Th>
                  <Th>Terms</Th>
                  <Th>Due Date</Th>
                  <Th className="text-center">Items</Th>
                  <Th className="text-right">Total Amount</Th>
                  <Th>Billed By</Th>
                  <Th className="text-right">Action</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100/60 dark:divide-slate-700 text-sm">
                {filtered.map((i) => (
                  <tr key={i.id} className="hover:bg-red-50/40 dark:hover:bg-red-950/20 transition-colors">
                    <Td className="font-bold text-red-700 dark:text-red-400 font-mono text-xs">
                      {i.number}
                    </Td>
                    <Td className="text-xs text-slate-600 dark:text-slate-300">
                      {fmtDate(i.date)}
                    </Td>
                    <Td>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{i.patientName}</div>
                      {i.areaRoute && <div className="text-[11px] text-slate-400">{i.areaRoute}</div>}
                    </Td>
                    <Td className="font-mono text-xs text-slate-600">
                      {i.dlNumber ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          {i.dlNumber}
                        </span>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td>
                      <Badge tone={i.paymentMethod === "credit" ? "amber" : i.paymentMethod === "bank" ? "blue" : "green"}>
                        {(i.paymentMethod || "cash").toUpperCase()}
                      </Badge>
                    </Td>
                    <Td className="text-xs font-mono">
                      {i.dueDate ? (
                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                          {fmtDate(i.dueDate)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td className="text-center text-xs font-semibold">
                      {i.items.length}
                    </Td>
                    <Td className="text-right font-black text-slate-900 dark:text-slate-100 text-xs">
                      {fmtCurrency(i.total)}
                    </Td>
                    <Td className="text-xs text-slate-500">
                      {i.createdBy}
                    </Td>
                    <Td className="text-right whitespace-nowrap">
                      <Button size="sm" variant="secondary" onClick={() => setView(i)}>
                        View Tax Invoice
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <EmptyState message="No wholesale invoices found matching your criteria." />
            )}
          </div>
        </CardBody>
      </Card>

      {/* Invoice View / Print Modal */}
      {view && <InvoicePrint invoice={view} onClose={() => setView(null)} />}
    </div>
  );
};

export default Invoices;
