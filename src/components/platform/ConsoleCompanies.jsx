import { useCallback, useEffect, useState } from "react";
import { Building2, KeyRound, Loader2, Power, ShieldCheck, Users } from "lucide-react";
import { platformConsole, consoleError } from "@/lib/platformConsoleClient";
import { companyAdmin } from "@/lib/companyAdminClient";
import { useToast } from "@/components/ui/use-toast";

export default function ConsoleCompanies({ overview, isPlatformOwner, onChanged }) {
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState("");
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [grants, setGrants] = useState([]);
  const [reason, setReason] = useState("");
  const [hours, setHours] = useState(4);
  const [busy, setBusy] = useState("");

  const companies = overview?.companies || [];

  const loadGrants = useCallback(async () => {
    try {
      const data = await platformConsole("list_grants");
      setGrants(data?.grants || []);
    } catch {
      setGrants([]);
    }
  }, []);

  const openCompany = useCallback(async (companyId) => {
    setSelectedId(companyId);
    setDetail(null);
    setDetailError("");
    setLoadingDetail(true);
    try {
      setDetail(await platformConsole("company_detail", { company_id: companyId }));
    } catch (error) {
      setDetailError(consoleError(error));
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadGrants();
  }, [loadGrants]);

  const grant = async () => {
    setBusy("grant");
    try {
      await platformConsole("create_grant", { company_id: selectedId, reason, hours });
      setReason("");
      await loadGrants();
      toast({ title: "Support access opened" });
      if (selectedId) await openCompany(selectedId);
    } catch (error) {
      toast({ title: "Access not granted", description: consoleError(error), variant: "destructive" });
    } finally {
      setBusy("");
    }
  };

  const revoke = async (id) => {
    setBusy(`revoke-${id}`);
    try {
      await platformConsole("revoke_grant", { id });
      await loadGrants();
      toast({ title: "Support access revoked" });
    } catch (error) {
      toast({ title: "Not revoked", description: consoleError(error), variant: "destructive" });
    } finally {
      setBusy("");
    }
  };

  const toggleStatus = async (company) => {
    setBusy(`status-${company.id}`);
    try {
      await companyAdmin("update_company", {
        company_id: company.id,
        status: company.status === "suspended" ? "active" : "suspended",
      });
      await onChanged?.();
      toast({ title: company.status === "suspended" ? "Company reactivated" : "Company suspended" });
    } catch (error) {
      toast({ title: "Not saved", description: consoleError(error), variant: "destructive" });
    } finally {
      setBusy("");
    }
  };

  const companyGrants = grants.filter((row) => row.company_id === selectedId);

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <section className="clay-card p-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Building2 className="h-4 w-4 text-violet-600" /> Companies
        </h2>
        {companies.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No companies yet.</p>
        ) : (
          <ul className="mt-3 space-y-1">
            {companies.map((company) => (
              <li key={company.id}>
                <button
                  type="button"
                  onClick={() => openCompany(company.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ${
                    selectedId === company.id ? "bg-violet-50 font-semibold text-violet-900" : "hover:bg-slate-50"
                  }`}
                >
                  <span className="min-w-0 truncate">{company.name}</span>
                  {company.status === "suspended" && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">OFF</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        {!selectedId && (
          <div className="clay-card p-6 text-sm text-slate-600">
            Pick a company to see its staff, tickets and support access.
          </div>
        )}

        {selectedId && loadingDetail && (
          <div className="clay-card flex items-center gap-2 p-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Opening company…
          </div>
        )}

        {selectedId && !loadingDetail && detailError && (
          <div className="clay-card p-5">
            <p className="text-sm font-semibold text-amber-800">Support access needed</p>
            <p className="mt-1 text-sm text-slate-600">{detailError}</p>
            {isPlatformOwner && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Why do you need access?"
                  className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  value={hours}
                  onChange={(event) => setHours(Number(event.target.value))}
                  className="min-h-10 rounded-lg border border-slate-300 px-2 py-2 text-sm"
                >
                  {[1, 4, 8, 24].map((value) => (
                    <option key={value} value={value}>{value}h</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={grant}
                  disabled={busy === "grant" || !reason.trim()}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {busy === "grant" ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  Open access
                </button>
              </div>
            )}
          </div>
        )}

        {detail && (
          <>
            <div className="clay-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{detail.company?.name}</h2>
                  <p className="text-sm text-slate-500">
                    {detail.staff?.length || 0} staff · {detail.tickets?.length || 0} tickets
                    {detail.grant ? ` · support access until ${new Date(detail.grant.expires_at).toLocaleTimeString()}` : ""}
                  </p>
                </div>
                {isPlatformOwner && (
                  <button
                    type="button"
                    onClick={() => toggleStatus(detail.company)}
                    disabled={busy === `status-${detail.company?.id}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {busy === `status-${detail.company?.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                    {detail.company?.status === "suspended" ? "Reactivate" : "Suspend"}
                  </button>
                )}
              </div>

              <h3 className="mt-4 flex items-center gap-2 text-sm font-bold text-slate-800">
                <Users className="h-4 w-4 text-violet-600" /> Staff
              </h3>
              <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
                {(detail.staff || []).map((person) => (
                  <li key={person.email} className="flex flex-wrap items-center justify-between gap-2 p-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-semibold text-slate-800">{person.full_name || person.email}</span>
                      <span className="ml-2 text-xs text-slate-500">{person.email}</span>
                    </span>
                    <span className="text-xs font-semibold text-violet-700">{person.company_role}</span>
                  </li>
                ))}
                {(detail.staff || []).length === 0 && <li className="p-3 text-sm text-slate-500">No staff yet.</li>}
              </ul>
            </div>

            <div className="clay-card p-5">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <ShieldCheck className="h-4 w-4 text-violet-600" /> Support access
              </h3>
              <ul className="mt-2 space-y-1">
                {companyGrants.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-semibold text-slate-800">{row.platform_user_email}</span>
                      <span className="ml-2 text-xs text-slate-500">{row.reason}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        row.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}>
                        {row.status}
                      </span>
                      {isPlatformOwner && row.status === "active" && (
                        <button
                          type="button"
                          onClick={() => revoke(row.id)}
                          disabled={busy === `revoke-${row.id}`}
                          className="text-xs font-semibold text-rose-700 hover:underline"
                        >
                          Revoke
                        </button>
                      )}
                    </span>
                  </li>
                ))}
                {companyGrants.length === 0 && <li className="text-sm text-slate-500">No support access opened.</li>}
              </ul>
              {isPlatformOwner && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Reason for access"
                    className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <select
                    value={hours}
                    onChange={(event) => setHours(Number(event.target.value))}
                    className="min-h-10 rounded-lg border border-slate-300 px-2 py-2 text-sm"
                  >
                    {[1, 4, 8, 24].map((value) => (
                      <option key={value} value={value}>{value}h</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={grant}
                    disabled={busy === "grant" || !reason.trim()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy === "grant" ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                    Grant access
                  </button>
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">
                Access is time-boxed and audited. Opening a company records who looked and why.
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  );
}