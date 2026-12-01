import React, { useRef, useState } from "react";
import type { Invoice } from "../store/types";
import { useStore } from "../store/store";
import { Button } from "./ui";
import { fmtCurrency, fmtDate, fmtDateTime, htmlToPdfBlob, flashToast } from "../utils/helpers";
import { Printer, FileDown, MessageCircle, X, Building2, Store, CreditCard, ShieldCheck } from "lucide-react";
import logoUrl from "../assets/logo.png";

const InvoicePrint: React.FC<{ invoice: Invoice; onClose: () => void }> = ({ invoice, onClose }) => {
  const { flags, data, currentBranch, currentUser } = useStore();
  const branch = data.branches.find((b) => b.id === (currentBranch?.id || currentUser?.branchId || "br_main"));
  
  // Find retail pharmacy customer details
  const retailer = data.patients.find((p) => p.id === invoice.patientId);

  const agencyProfile = {
    name: branch?.storeName || branch?.name || "GURU PHARMA AGENCY",
    address: branch?.address || "Plot 42, Pharma Complex,\nWholesale Medicine Market,\nChennai - 600001",
    phone: branch?.phone || "+91 98400 12345",
    gstNumber: branch?.gstNumber || "33AAAAA0000A1Z5",
    dlNumber: branch?.dlNumber || "DL: 20B/1124/2021, 21B/1124/2021",
    fssaiNumber: branch?.fssaiNumber || "12421008000456",
    email: branch?.email || "orders@gurupharmaagency.com",
    bankName: branch?.bankName || "HDFC Bank",
    bankAccount: branch?.bankAccount || "50200012345678",
    bankIfsc: branch?.bankIfsc || "HDFC0001234",
    bankBranch: branch?.bankBranch || "Central Wholesale Branch",
  };

  const [busy, setBusy] = useState<"pdf" | "wa" | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => window.print();

  const buildPdf = () => {
    if (!printRef.current) throw new Error("Invoice not ready");
    return htmlToPdfBlob(printRef.current);
  };

  const handleSavePdf = async () => {
    setBusy("pdf");
    try {
      const blob = await buildPdf();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoice.number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      flashToast(`Wholesale Invoice ${invoice.number} saved as PDF`);
    } catch {
      flashToast("Could not generate the PDF", "warn");
    } finally {
      setBusy(null);
    }
  };

  const [sentTo, setSentTo] = useState<{ phone: string; method: "share" | "wa" } | null>(null);

  const waNumber = (raw?: string) => {
    let d = (raw || "").replace(/\D/g, "");
    if (d.length === 10) d = "91" + d;
    else if (d.length === 11 && d.startsWith("0")) d = "91" + d.slice(1);
    else if (d.length === 12 && d.startsWith("91")) d = d;
    return d;
  };

  const prettyPhone = (raw?: string) => {
    const d = waNumber(raw);
    return d ? `+${d}` : "";
  };

  const handleWhatsApp = async () => {
    setBusy("wa");
    const phone = waNumber(invoice.patientPhone || retailer?.phone);
    const summary =
      `*${agencyProfile.name}*\n` +
      `*Wholesale Tax Invoice ${invoice.number}*\n` +
      `Billed To: ${invoice.patientName}\n` +
      `Date: ${fmtDate(invoice.date)}\n` +
      `Payment Terms: ${invoice.paymentMethod === "credit" ? `${invoice.creditDays || 21} Days Credit` : (invoice.paymentMethod || "CASH").toUpperCase()}\n` +
      (invoice.dueDate ? `Due Date: ${fmtDate(invoice.dueDate)}\n` : "") +
      `Invoice Total: ${fmtCurrency(invoice.total)}\n\n` +
      `Thank you for your business!`;
    try {
      const blob = await buildPdf();
      const file = new File([blob], `${invoice.number}.pdf`, { type: "application/pdf" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: invoice.number, text: summary });
        setSentTo({ phone: prettyPhone(invoice.patientPhone || retailer?.phone) || "WhatsApp", method: "share" });
        flashToast(`Invoice ${invoice.number} shared with retail pharmacy`);
        setBusy(null);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${invoice.number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      const target = phone ? `https://wa.me/${phone}?text=${encodeURIComponent(summary)}` : `https://wa.me/?text=${encodeURIComponent(summary)}`;
      window.open(target, "_blank");
      setSentTo({ phone: prettyPhone(invoice.patientPhone || retailer?.phone), method: "wa" });
      flashToast(phone ? `WhatsApp opened for ${prettyPhone(invoice.patientPhone || retailer?.phone)}` : "WhatsApp opened");
    } catch {
      flashToast("PDF downloaded", "warn");
    } finally {
      setBusy(null);
    }
  };

  const spin = <span className="w-3.5 h-3.5 border-2 border-current/40 border-t-current rounded-full animate-spin" />;

  // Calculate GST breakdowns
  const gstBreakup = React.useMemo(() => {
    const map: Record<number, { taxable: number; cgst: number; sgst: number; total: number }> = {};
    invoice.items.forEach((it) => {
      const rate = it.price;
      const qty = it.qty;
      const itemDisc = it.discountPct ? (rate * qty * it.discountPct) / 100 : 0;
      const taxable = rate * qty - itemDisc;
      const gstPct = it.gst || 12;
      const halfRate = gstPct / 2;
      const cgst = (taxable * halfRate) / 100;
      const sgst = (taxable * halfRate) / 100;
      if (!map[gstPct]) map[gstPct] = { taxable: 0, cgst: 0, sgst: 0, total: 0 };
      map[gstPct].taxable += taxable;
      map[gstPct].cgst += cgst;
      map[gstPct].sgst += sgst;
      map[gstPct].total += cgst + sgst;
    });
    return map;
  }, [invoice.items]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto">
        {/* Sticky Action Toolbar */}
        <div className="no-print sticky top-0 bg-white border-b border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-2 z-10">
          <div>
            <span className="font-bold text-slate-800 text-base">Wholesale Tax Invoice: {invoice.number}</span>
            <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded bg-red-100 text-red-800 uppercase">
              B2B Retail Sale
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handlePrint}>
              <Printer className="w-4 h-4" /> <span className="hidden sm:inline">Print Invoice</span>
            </Button>
            {flags.btnSavePdf && (
              <Button size="sm" onClick={handleSavePdf} disabled={busy === "pdf"}>
                {busy === "pdf" ? spin : <FileDown className="w-4 h-4" />} <span className="hidden sm:inline">Save PDF</span>
              </Button>
            )}
            {flags.btnWhatsApp && (
              <button
                onClick={handleWhatsApp}
                disabled={busy === "wa"}
                title={invoice.patientPhone ? `Send to ${prettyPhone(invoice.patientPhone)}` : "Open WhatsApp chat"}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-white bg-[#25D366] hover:bg-[#1ebe5b] active:scale-95 disabled:opacity-60 transition-all shadow-xs"
              >
                {busy === "wa" ? spin : <MessageCircle className="w-4 h-4" />}
                <span className="hidden sm:inline">Share with Retailer</span>
              </button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X className="w-4 h-4" /> <span className="hidden sm:inline">Close</span>
            </Button>
          </div>
        </div>

        {/* Printable Wholesale Invoice Sheet */}
        <div id="print-area" ref={printRef} className="p-6 sm:p-8 text-slate-900 bg-white text-xs leading-normal">
          {/* Header Banner */}
          <div className="border-b-2 border-red-800 pb-3 mb-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img src={logoUrl} alt="Agency logo" className="w-14 h-14 object-contain shrink-0" />
                <div>
                  <h1 className="text-2xl font-black tracking-tight text-red-900 uppercase">
                    {agencyProfile.name}
                  </h1>
                  <div className="text-[11px] font-bold text-red-700 tracking-wider uppercase">
                    Wholesale Pharmaceutical Distributors &amp; Stockists
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1 max-w-md whitespace-pre-line leading-relaxed">
                    {agencyProfile.address}
                  </div>
                </div>
              </div>

              <div className="text-right text-[11px] space-y-0.5">
                <div className="inline-block bg-red-800 text-white font-extrabold text-xs px-2.5 py-0.5 rounded tracking-wide mb-1">
                  TAX INVOICE
                </div>
                <div><span className="font-semibold text-slate-700">Wholesale D.L. No:</span> <b className="font-mono text-slate-900">{agencyProfile.dlNumber}</b></div>
                <div><span className="font-semibold text-slate-700">GSTIN:</span> <b className="font-mono text-slate-900">{agencyProfile.gstNumber}</b></div>
                <div><span className="font-semibold text-slate-700">FSSAI No:</span> <span className="font-mono">{agencyProfile.fssaiNumber}</span></div>
                <div><span className="font-semibold text-slate-700">Phone:</span> {agencyProfile.phone}</div>
                <div><span className="font-semibold text-slate-700">Email:</span> {agencyProfile.email}</div>
              </div>
            </div>
          </div>

          {/* Parties Meta Box */}
          <div className="grid grid-cols-2 gap-4 mb-4 border border-red-200 rounded-xl p-3.5 bg-red-50/25">
            {/* Buyer Details (Retail Pharmacy) */}
            <div className="border-r border-red-100 pr-3">
              <div className="text-[10px] font-bold text-red-800 uppercase tracking-wider mb-1">
                Billed To (Retail Pharmacy / Buyer):
              </div>
              <div className="font-extrabold text-sm text-slate-900">
                {invoice.patientName || invoice.pharmacyName || retailer?.name}
              </div>
              {retailer?.contactPerson && (
                <div className="text-slate-600 mt-0.5">
                  <span className="font-semibold text-slate-700">Attn:</span> {retailer.contactPerson}
                </div>
              )}
              <div className="text-slate-600 mt-0.5 whitespace-pre-line leading-relaxed">
                <span className="font-semibold text-slate-700">Address:</span> {retailer?.address || invoice.areaRoute || "Registered Pharmacy Address"}
              </div>
              <div className="mt-1 pt-1 border-t border-red-100 space-y-0.5">
                <div>
                  <span className="font-semibold text-slate-700">Retail D.L. No:</span>{" "}
                  <b className="font-mono text-emerald-800">{invoice.dlNumber || retailer?.dlNumber || "20/TN/VALID"}</b>
                </div>
                <div>
                  <span className="font-semibold text-slate-700">Buyer GSTIN:</span>{" "}
                  <b className="font-mono text-slate-900">{invoice.gstNumber || retailer?.gstNumber || "33AABCA0000Z1"}</b>
                </div>
                {retailer?.phone && (
                  <div><span className="font-semibold text-slate-700">Phone:</span> {retailer.phone}</div>
                )}
              </div>
            </div>

            {/* Invoice Meta */}
            <div className="pl-2 space-y-1 text-right">
              <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Invoice Particulars</div>
              <div><span className="text-slate-600">Invoice No:</span> <b className="font-mono text-sm text-red-900">{invoice.number}</b></div>
              <div><span className="text-slate-600">Invoice Date:</span> <b className="font-mono">{fmtDate(invoice.date)}</b></div>
              <div>
                <span className="text-slate-600">Payment Terms:</span>{" "}
                <span className="font-bold text-red-800 uppercase">
                  {invoice.paymentMethod === "credit" ? `${invoice.creditDays || retailer?.creditDays || 21} Days Credit` : (invoice.paymentMethod || "CASH").toUpperCase()}
                </span>
              </div>
              {invoice.dueDate && (
                <div><span className="text-slate-600">Payment Due Date:</span> <b className="font-mono text-rose-700">{fmtDate(invoice.dueDate)}</b></div>
              )}
              <div><span className="text-slate-600">Billed By:</span> <span className="font-semibold">{invoice.createdBy}</span></div>
              {invoice.areaRoute && <div><span className="text-slate-600">Delivery Beat:</span> {invoice.areaRoute}</div>}
              {invoice.posRef && <div className="text-[10px] text-violet-800 font-semibold font-mono">Ref / Trx: {invoice.posRef}</div>}
            </div>
          </div>

          {/* B2B Items Table */}
          <table className="w-full border-collapse border border-red-200 text-xs mb-3">
            <thead>
              <tr className="bg-red-700 text-white font-semibold text-[11px]">
                <th className="border border-red-800 px-2 py-1.5 text-center w-8">#</th>
                <th className="border border-red-800 px-2 py-1.5 text-left">Product Description</th>
                <th className="border border-red-800 px-2 py-1.5 text-center w-16">HSN</th>
                <th className="border border-red-800 px-2 py-1.5 text-center w-20">Batch</th>
                <th className="border border-red-800 px-2 py-1.5 text-center w-16">Exp</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-16">MRP (₹)</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-18">PTR Rate (₹)</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-12">Qty</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-12">Free</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-12">Dis%</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-12">GST%</th>
                <th className="border border-red-800 px-2 py-1.5 text-right w-20">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((it, idx) => {
                const lineGross = it.qty * it.price;
                const discAmt = it.discountPct ? (lineGross * it.discountPct) / 100 : 0;
                const lineNet = lineGross - discAmt;
                return (
                  <tr key={idx} className="border-b border-red-100/70 even:bg-red-50/20 hover:bg-red-50/40">
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-center text-slate-500">{idx + 1}</td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 font-bold text-slate-900">
                      {it.name}
                      {it.pack && <span className="text-[10px] text-slate-500 font-normal ml-1">({it.pack})</span>}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-center font-mono text-slate-600">
                      {it.hsn || "3004"}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-center font-mono font-medium text-slate-800">
                      {it.batch}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-center font-mono text-slate-700">
                      {it.narcotic ? "Sch X" : "Valid"}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono text-slate-600">
                      {fmtCurrency(it.mrp || it.price * 1.3).replace("₹", "")}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono font-semibold text-slate-800">
                      {fmtCurrency(it.price).replace("₹", "")}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono font-bold text-slate-900">
                      {it.qty}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono text-emerald-700 font-semibold">
                      {it.freeQty || 0}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono text-slate-600">
                      {it.discountPct ? `${it.discountPct}%` : "—"}
                    </td>
                    <td className="border-r border-red-100/70 px-2 py-1.5 text-right font-mono text-slate-600">
                      {it.gst}%
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-bold text-red-950">
                      {fmtCurrency(lineNet).replace("₹", "")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Lower Summary Section */}
          <div className="grid grid-cols-12 gap-3 mb-4">
            {/* Left box: Bank info & GST breakup table */}
            <div className="col-span-7 space-y-2">
              {/* GST Breakup */}
              <div className="border border-red-200 rounded-xl p-2.5 bg-red-50/25">
                <div className="text-[10px] font-bold text-red-800 uppercase mb-1">GST Tax Analysis</div>
                <table className="w-full text-[10px]">
                  <thead>
                    <tr className="border-b border-red-200/80 text-slate-500 font-semibold">
                      <th className="text-left pb-0.5">Tax Slab</th>
                      <th className="text-right pb-0.5">Taxable Val</th>
                      <th className="text-right pb-0.5">CGST</th>
                      <th className="text-right pb-0.5">SGST</th>
                      <th className="text-right pb-0.5">Total Tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(gstBreakup).map(([rate, v]) => (
                      <tr key={rate} className="border-b border-red-100/50">
                        <td className="py-0.5 font-bold">{rate}% GST</td>
                        <td className="text-right py-0.5 font-mono">{fmtCurrency(v.taxable)}</td>
                        <td className="text-right py-0.5 font-mono">{fmtCurrency(v.cgst)}</td>
                        <td className="text-right py-0.5 font-mono">{fmtCurrency(v.sgst)}</td>
                        <td className="text-right py-0.5 font-mono font-semibold">{fmtCurrency(v.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bank Details */}
              <div className="border border-red-200 rounded-xl p-2.5 bg-red-50/25 text-[10px] leading-tight space-y-0.5">
                <div className="font-bold text-red-900 uppercase">Bank RTGS / NEFT Details for Payment:</div>
                <div><span className="text-slate-500">Bank Name:</span> <b>{agencyProfile.bankName}</b> | <span className="text-slate-500">Branch:</span> {agencyProfile.bankBranch}</div>
                <div><span className="text-slate-500">Current A/C No:</span> <b className="font-mono text-slate-900">{agencyProfile.bankAccount}</b> | <span className="text-slate-500">IFSC:</span> <b className="font-mono">{agencyProfile.bankIfsc}</b></div>
              </div>
            </div>

            {/* Right box: Final totals */}
            <div className="col-span-5 border border-red-200 rounded-xl p-3 bg-red-50/40 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (Gross PTR):</span>
                <span className="font-mono font-semibold">{fmtCurrency(invoice.subtotal)}</span>
              </div>
              {invoice.discount > 0 && (
                <div className="flex justify-between text-rose-700">
                  <span>Trade Discount ({invoice.discountType === "percent" ? `${invoice.discountValue}%` : "Fixed"}):</span>
                  <span className="font-mono">- {fmtCurrency(invoice.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Total Taxable Value:</span>
                <span className="font-mono font-semibold">{fmtCurrency(Math.max(0, invoice.subtotal - invoice.discount))}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>GST Tax (CGST + SGST):</span>
                <span className="font-mono font-semibold">{fmtCurrency(invoice.taxAmount)}</span>
              </div>
              <div className="flex justify-between text-base font-black border-t-2 border-red-700 pt-1.5 mt-1 text-red-900">
                <span>Net Total Payable:</span>
                <span className="font-mono">{fmtCurrency(invoice.total)}</span>
              </div>
              <div className="text-[10px] text-right text-slate-500 italic">
                (Inclusive of all applicable wholesale taxes)
              </div>
            </div>
          </div>

          {/* Statutory Declaration and Signatures */}
          <div className="border-t border-red-200 pt-3 text-[10px] text-slate-600 leading-relaxed">
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-8 space-y-1">
                <div className="font-bold text-red-900 uppercase">Statutory Wholesale Conditions &amp; Warranty:</div>
                <p>
                  1. Certified that the medicines mentioned in this invoice are sold in compliance with the provisions of Section 18 of the Drugs and Cosmetics Act 1940 and rules framed thereunder.
                </p>
                <p>
                  2. Goods once sold will not be accepted back without prior written authorization. Breakage/Expiry claims must be reported within 7 days of invoice date.
                </p>
                <p>
                  3. Interest @ 18% p.a. will be levied on bills unpaid after the agreed credit period ({invoice.creditDays || 21} days).
                </p>
              </div>

              <div className="col-span-4 text-right flex flex-col justify-between pt-2">
                <div className="font-bold text-slate-800">For {agencyProfile.name}</div>
                <div className="pt-8 font-semibold text-slate-700 border-t border-red-300 inline-block">
                  Authorized Signatory
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* WhatsApp delivery alert */}
      {sentTo && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-[#25D366] flex items-center justify-center mb-3">
              <MessageCircle className="w-6 h-6 text-white" />
            </div>
            <h3 className="text-base font-bold text-slate-800">Dispatched via WhatsApp</h3>
            <p className="text-xs text-slate-600 mt-2">
              Invoice <b>{invoice.number}</b> ({fmtCurrency(invoice.total)}) sent to <b>{invoice.patientName}</b>.
            </p>
            <button
              onClick={() => setSentTo(null)}
              className="mt-4 w-full py-2 rounded-lg bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold text-sm transition"
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default InvoicePrint;
