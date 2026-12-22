import { useCallback, useEffect, useState } from "react";
import { Building2, ClipboardList, LifeBuoy, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import { platformConsole, consoleError } from "@/lib/platformConsoleClient";
import ConsoleCompanies from "@/components/platform/ConsoleCompanies";
import ConsoleOnboarding from "@/components/platform/ConsoleOnboarding";
import ConsoleSupport from "@/components/platform/ConsoleSupport";

const TABS = [
  { id: "companies", label: "Companies", icon: Building2 },
  { id: "onboarding", label: "Onboarding", icon: ClipboardList },
  { id: "support", label: "Support", icon: LifeBuoy },
];

export default function PlatformConsole() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("companies");

  const load = useCallback(async () => {
    try {
      setOverview(await platformConsole("overview"));
      setError("");
    } catch (loadError) {
      setError(consoleError(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = "Platform Console";
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading the console…
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="clay-card p-6">
          <div className="flex items-start gap-3 text-rose-700">
            <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0" />
            <div>
              <p className="font-semibold">The platform console is not available to this account</p>
              <p className="mt-1 text-sm text-slate-600">{error}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const counts = overview?.counts || {};
  const chips = [
    { label: "Companies", value: counts.companies ?? 0 },
    { label: "Onboarding open", value: counts.onboarding_open ?? 0 },
    { label: "Open tickets", value: counts.tickets_open ?? 0 },
    { label: "Urgent", value: counts.tickets_urgent ?? 0 },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Platform Console</h1>
          <p className="text-sm text-slate-600">
            Run the platform: onboard companies, take in their data, and support them.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {chips.map((chip) => (
          <div key={chip.label} className="clay-card p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{chip.label}</p>
            <p className="text-xl font-bold text-slate-900">{chip.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
                active ? "bg-violet-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-4 w-4" /> {item.label}
            </button>
          );
        })}
      </div>

      {tab === "companies" && (
        <ConsoleCompanies
          overview={overview}
          isPlatformOwner={overview?.is_platform_owner === true}
          onChanged={load}
        />
      )}
      {tab === "onboarding" && (
        <ConsoleOnboarding
          isPlatformOwner={overview?.is_platform_owner === true}
          onChanged={load}
        />
      )}
      {tab === "support" && <ConsoleSupport companies={overview?.companies || []} onChanged={load} />}
    </div>
  );
}