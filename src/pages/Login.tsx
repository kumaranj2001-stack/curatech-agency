import React, { useState } from "react";
import { useStore } from "../store/store";
import { useTheme } from "../store/theme";
import { Button, Input, Label, PasswordInput } from "../components/ui";
import { sanitizeUsername, sanitizePassword } from "../utils/security";
import { Activity, ShieldCheck, Network, Loader2, Moon, Sun, ClipboardCheck } from "lucide-react";
import logoUrl from "../assets/logo.png";
import Privacy from "./Privacy";

const Login: React.FC = () => {
  const { login } = useStore();
  const { theme, toggle } = useTheme();
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  /* Sign-in stays available at all times — snappy 0ms local response */
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!agreePrivacy) {
      setErr("Please accept the Privacy Policy to proceed.");
      return;
    }
    setLoading(true);
    setTimeout(() => {
      const r = login(sanitizeUsername(u), sanitizePassword(p));
      if (!r.ok) setErr(r.message || "Login failed");
      setLoading(false);
    }, 150);
  };

  if (showPrivacy) return <Privacy onBack={() => setShowPrivacy(false)} />;

  return (
    <div className="min-h-screen flex bg-[#fff8f8] dark:bg-slate-900 transition-colors">
      <style>{`
        @keyframes ecg-dash { to { stroke-dashoffset: -480; } }
        @keyframes rise-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
        .ecg-path { stroke-dasharray: 240 240; animation: ecg-dash 3.2s linear infinite; }
        .rise { animation: rise-in .5s cubic-bezier(.22,1,.36,1) both; }
        .rise-1 { animation-delay: .05s; } .rise-2 { animation-delay: .15s; } .rise-3 { animation-delay: .25s; }
        .grid-bg {
          background-image:
            linear-gradient(rgba(244,63,94,.08) 1px, transparent 1px),
            linear-gradient(90deg, rgba(244,63,94,.08) 1px, transparent 1px);
          background-size: 34px 34px;
        }
      `}</style>

      {/* ── Brand panel ── */}
      <aside className="relative hidden lg:flex w-[46%] xl:w-[42%] flex-col justify-between overflow-hidden bg-gradient-to-br from-rose-950 via-red-950 to-neutral-950 text-white p-10">
        <div className="absolute inset-0 grid-bg opacity-70" />
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-red-500/20 blur-3xl" />
        <div className="absolute -bottom-40 -left-24 w-96 h-96 rounded-full bg-rose-500/15 blur-3xl" />

        <div className="relative flex items-center gap-3 rise rise-1">
          <div className="w-12 h-12 rounded-xl bg-white ring-1 ring-white/20 flex items-center justify-center overflow-hidden shadow-lg shadow-red-950/50">
            <img src={logoUrl} alt="Guru logo" className="w-10 h-10 object-contain" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-tight leading-none">GU<span className="text-red-400">RU</span> <span className="text-xs font-bold text-rose-300">AGENCY</span></div>
            <div className="text-[11px] text-rose-200/70 tracking-wide mt-0.5">PHARMA WHOLESALE ERP</div>
          </div>
        </div>

        <div className="relative">
          <h1 className="text-4xl xl:text-5xl font-extrabold tracking-tight leading-[1.05] rise rise-2">
            Every pharmacy.<br />Every batch.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-red-400 via-rose-300 to-amber-200">One console.</span>
          </h1>

          {/* living ECG line */}
          <div className="mt-8 rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm p-4 rise rise-3">
            <div className="flex items-center justify-between text-[11px] font-semibold tracking-widest text-rose-200/80 mb-2">
              <span className="flex items-center gap-1.5"><Activity className="w-3.5 h-3.5 text-rose-400" /> SYSTEM VITALS</span>
              <span className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                SYSTEM READY
              </span>
            </div>
            <svg viewBox="0 0 480 64" className="w-full h-14" preserveAspectRatio="none">
              <path
                className="ecg-path"
                d="M0 32 H70 L82 32 L92 12 L104 52 L116 24 L126 32 H200 L212 32 L222 16 L234 48 L246 32 H330 L342 32 L352 10 L364 54 L376 26 L386 32 H480"
                fill="none" stroke="url(#ecggrad)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
              />
              <defs>
                <linearGradient id="ecggrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f87171" />
                  <stop offset="100%" stopColor="#fda4af" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          {/* 3 feature tiles */}
          <div className="grid grid-cols-3 gap-3 mt-4 rise rise-3">
            {[
              { icon: ShieldCheck, label: "Drug License (20B/21B)", desc: "Statutory Wholesale B2B Invoices" },
              { icon: Network, label: "Retail Pharmacy CRM", desc: "Routes, beats & credit ledger" },
              { icon: ClipboardCheck, label: "PTR & Bonus Schemes", desc: "Wholesale margin & free goods" },
            ].map((f) => (
              <div key={f.label} className="rounded-xl border border-white/10 bg-white/5 p-3 hover:bg-white/10 hover:-translate-y-0.5 transition-all duration-200">
                <f.icon className="w-4 h-4 text-red-400 mb-1.5" />
                <div className="text-xs font-semibold leading-snug">{f.label}</div>
                <div className="text-[11px] text-rose-200/70 leading-tight mt-0.5">{f.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative text-[11px] text-rose-200/60">© {new Date().getFullYear()} Guru Agency · Pharma Wholesale ERP</div>
      </aside>

      {/* ── Form panel ── */}
      <main className="relative flex-1 flex items-center justify-center p-6 bg-[#fff8f8] dark:bg-slate-900">
        <button
          onClick={toggle}
          className="absolute top-4 right-4 w-10 h-10 rounded-xl flex items-center justify-center bg-white dark:bg-slate-800 border border-red-100 dark:border-slate-700 shadow-sm hover:shadow-md hover:scale-105 active:scale-95 transition-all text-slate-600 dark:text-slate-300"
          title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
        >
          {theme === "light" ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
        </button>

        <div className="w-full max-w-sm">
          {/* mobile brand */}
          <div className="lg:hidden flex items-center gap-3 mb-8 rise rise-1">
            <div className="w-12 h-12 rounded-xl bg-white ring-1 ring-red-200 dark:ring-slate-600 flex items-center justify-center overflow-hidden shadow-lg shadow-red-200/50 dark:shadow-none">
              <img src={logoUrl} alt="Guru logo" className="w-10 h-10 object-contain" />
            </div>
            <div>
              <div className="text-xl font-extrabold tracking-tight text-slate-800 dark:text-slate-100">GU<span className="text-red-600 dark:text-red-400">RU</span> <span className="text-xs font-bold text-red-700">AGENCY</span></div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tracking-wide">Pharma Wholesale ERP</div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl shadow-red-500/5 dark:shadow-none border border-red-100 dark:border-slate-700 p-7 rise rise-2">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">Sign in</h2>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">Access wholesale agency console</p>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label htmlFor="login-username">Username</Label>
                <Input
                  id="login-username"
                  value={u}
                  onChange={(e) => setU(e.target.value)}
                  placeholder="Enter username"
                  required
                  autoFocus
                />
              </div>

              <div>
                <Label htmlFor="login-password">Password</Label>
                <PasswordInput
                  id="login-password"
                  value={p}
                  onChange={(e) => setP(e.target.value)}
                  placeholder="Enter password"
                  required
                />
              </div>

              {/* Mandatory Privacy Policy checkbox placed between password field and Login button */}
              <div className="pt-1">
                <label htmlFor="privacy-policy" className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-600 dark:text-slate-400 select-none">
                  <input
                    type="checkbox"
                    id="privacy-policy"
                    name="privacyPolicy"
                    checked={agreePrivacy}
                    onChange={(e) => {
                      setAgreePrivacy(e.target.checked);
                      if (e.target.checked && err.toLowerCase().includes("privacy")) {
                        setErr("");
                      }
                    }}
                    required
                    className="mt-0.5 h-4 w-4 rounded border-red-200 dark:border-slate-600 text-red-600 focus:ring-red-400 cursor-pointer accent-red-600 shrink-0"
                  />
                  <span>
                    I agree to the{" "}
                    <button
                      type="button"
                      onClick={() => setShowPrivacy(true)}
                      className="text-red-600 dark:text-red-400 font-semibold underline underline-offset-2 hover:text-red-700 dark:hover:text-red-300"
                    >
                      Privacy Policy
                    </button>
                  </span>
                </label>
              </div>

              {err && (
                <div className="text-rose-600 dark:text-rose-400 text-sm bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
                  {err}
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={loading}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {loading ? "Logging in..." : "Login"}
              </Button>
            </form>
          </div>

          <div className="text-center text-xs text-slate-400 dark:text-slate-500 mt-5 rise rise-3">
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="underline underline-offset-2 hover:text-red-600 dark:hover:text-red-400 transition-colors"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Login;
