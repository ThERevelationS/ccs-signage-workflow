import { useCallback, useEffect, useState } from "react";
import { Check, ClipboardList, Loader2, Package, Plus, X } from "lucide-react";
import {
  ONBOARDING_STATUS_LABELS,
  PACKAGE_STATUS_LABELS,
  SOURCE_LABELS,
  consoleError,
  platformConsole,
} from "@/lib/platformConsoleClient";
import { useToast } from "@/components/ui/use-toast";

const EMPTY_FORM = {
  company_name: "",
  owner_full_name: "",
  owner_email: "",
  owner_phone: "",
  source: "new_company",
  source_software: "",
};

export default function ConsoleOnboarding({ isPlatformOwner, onChanged }) {
  const { toast } = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await platformConsole("list_onboarding");
      setRows(data?.onboarding || []);
    } catch (error) {
      toast({ title: "Onboarding could not be loaded", description: consoleError(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = rows.find((row) => row.id === selectedId) || null;

  const run = async (key, action, payload, successTitle) => {
    setBusy(key);
    try {
      await platformConsole(action, payload);
      await load();
      onChanged?.();
      toast({ title: successTitle });
      return true;
    } catch (error) {
      toast({ title: "Not saved", description: consoleError(error), variant: "destructive" });
      return false;
    } finally {
      setBusy("");
    }
  };

  const create = async (event) => {
    event.preventDefault();
    const done = await run("create", "create_onboarding", form, "Onboarding opened");
    if (done) {
      setForm(EMPTY_FORM);
      setShowForm(false);
    }
  };

  const setPackageStatus = (item, status) => {
    if (!selected) return;
    const next = (selected.data_packages || []).map((row) =>
      row.key === item.key ? { ...row, status } : row,
    );
    run(`pkg-${item.key}`, "update_onboarding", { id: selected.id, data_packages: next }, "Data package updated");
  };

  return (
    <div className="space-y-4">
      <section className="clay-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ClipboardList className="h-4 w-4 text-violet-600" /> Owner registrations & onboarding
            </h2>
            <p className="text-sm text-slate-500">
              Requests come in from the public owner registration page. Approving one creates the company and its first owner.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowForm((value) => !value)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Plus className="h-4 w-4" /> Add manually
          </button>
        </div>

        {showForm && (
          <form onSubmit={create} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
            <input required value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              placeholder="Company name" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input required type="email" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })}
              placeholder="Owner email" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={form.owner_full_name} onChange={(e) => setForm({ ...form, owner_full_name: e.target.value })}
              placeholder="Owner full name" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input value={form.owner_phone} onChange={(e) => setForm({ ...form, owner_phone: e.target.value })}
              placeholder="Owner phone" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}
              className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm">
              {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <input value={form.source_software} onChange={(e) => setForm({ ...form, source_software: e.target.value })}
              placeholder="Software they use today" className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy === "create"}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Open onboarding
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center gap-2 p-4 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : rows.length === 0 ? (
          <p className="p-4 text-sm text-slate-500">No registrations yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(row.id === selectedId ? "" : row.id)}
                  className={`flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left text-sm ${
                    selectedId === row.id ? "bg-violet-50" : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900">{row.company_name}</span>
                    <span className="ml-2 text-xs text-slate-500">{row.owner_email}</span>
                    <span className="ml-2 text-xs text-slate-400">{SOURCE_LABELS[row.source] || row.source}</span>
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {ONBOARDING_STATUS_LABELS[row.status] || row.status}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selected && (
        <section className="clay-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900">{selected.company_name}</h3>
              <p className="text-sm text-slate-500">
                {selected.owner_full_name || "Owner"} · {selected.owner_email}
                {selected.owner_phone ? ` · ${selected.owner_phone}` : ""}
              </p>
              {selected.notes && <p className="mt-1 text-sm text-slate-600">{selected.notes}</p>}
            </div>
            <select
              value={selected.status}
              onChange={(event) => run("status", "update_onboarding", { id: selected.id, status: event.target.value }, "Status updated")}
              className="min-h-10 rounded-lg border border-slate-300 px-2 py-2 text-sm"
            >
              {["requested", "reviewing", "data_collection", "importing", "live", "declined"].map((value) => (
                <option key={value} value={value}>{ONBOARDING_STATUS_LABELS[value]}</option>
              ))}
            </select>
          </div>

          <h4 className="mt-4 flex items-center gap-2 text-sm font-bold text-slate-800">
            <Package className="h-4 w-4 text-violet-600" /> Data to collect and import
          </h4>
          <ul className="mt-2 space-y-1">
            {(selected.data_packages || []).map((item) => (
              <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
                <span className="font-medium text-slate-800">{item.label}</span>
                <select
                  value={item.status}
                  onChange={(event) => setPackageStatus(item, event.target.value)}
                  disabled={busy === `pkg-${item.key}`}
                  className="min-h-9 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                >
                  {Object.entries(PACKAGE_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </li>
            ))}
            {(selected.data_packages || []).length === 0 && (
              <li className="text-sm text-slate-500">No data packages on this record.</li>
            )}
          </ul>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isPlatformOwner && !selected.company_id && (
              <button
                type="button"
                onClick={() => run("approve", "approve_onboarding", { id: selected.id }, "Company created from onboarding")}
                disabled={busy === "approve"}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Approve & create company
              </button>
            )}
            {selected.company_id && (
              <span className="text-sm font-semibold text-emerald-700">Company created</span>
            )}
            {selected.status !== "declined" && (
              <>
                <input
                  value={declineReason}
                  onChange={(event) => setDeclineReason(event.target.value)}
                  placeholder="Reason to decline"
                  className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => run("decline", "decline_onboarding", { id: selected.id, reason: declineReason }, "Registration declined")}
                  disabled={busy === "decline"}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <X className="h-4 w-4" /> Decline
                </button>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}