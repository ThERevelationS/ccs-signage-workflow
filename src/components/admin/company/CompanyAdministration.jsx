import { useCallback, useEffect, useState } from "react";
import { Building2, Loader2, ShieldAlert, RefreshCw, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { companyAdmin, companyAdminError, companyRoleLabel } from "@/lib/companyAdminClient";
import CompanyPlatformPanel from "./CompanyPlatformPanel";
import CompanyStaffPanel from "./CompanyStaffPanel";
import CompanyAuditPanel from "./CompanyAuditPanel";

export default function CompanyAdministration() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await companyAdmin("overview");
      setOverview(data);
      setSelectedCompanyId((previous) => previous || data?.company?.id || "");
    } catch (loadError) {
      setError(companyAdminError(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center p-10 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading company…
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="clay-card p-6">
        <div className="flex items-start gap-3 text-rose-700">
          <ShieldAlert className="mt-0.5 h-5 w-5 flex-shrink-0" />
          <div>
            <p className="font-semibold">Company information could not be loaded</p>
            <p className="mt-1 text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={load}
              className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const company = overview?.company || null;
  const canManage = overview?.can_manage === true;
  const isPlatformOwner = overview?.is_platform_owner === true;
  const activeCompanyId = isPlatformOwner
    ? selectedCompanyId || company?.id || ""
    : company?.id || "";

  return (
    <div className="space-y-4">
      <section className="clay-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-100 text-violet-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {company?.name || "No company assigned"}
              </h2>
              <p className="text-sm text-slate-500">
                {isPlatformOwner ? "Platform owner" : companyRoleLabel(overview?.company_role)}
                {company?.staff_count !== undefined && ` · ${overview.staff_count} staff`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {company?.status === "suspended" && (
              <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                Suspended
              </span>
            )}
            {overview?.unassigned && (
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                Adopted into the default company
              </span>
            )}
            {isPlatformOwner && (
              <Link
                to="/PlatformConsole"
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Platform Console <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <button
              type="button"
              onClick={load}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" /> Refresh
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Each person works for one company. Staff cannot be moved between companies except by a
          platform owner, and no one can belong to two companies at once.
        </p>
      </section>

      {!canManage && !isPlatformOwner && (
        <section className="clay-card p-6 text-sm text-slate-600">
          Company staff management is limited to company owners and admins.
        </section>
      )}

      {isPlatformOwner && (
        <CompanyPlatformPanel
          overview={overview}
          selectedCompanyId={activeCompanyId}
          onSelectCompany={setSelectedCompanyId}
          onChanged={load}
        />
      )}

      {canManage && activeCompanyId && (
        <CompanyStaffPanel
          companyId={activeCompanyId}
          isPlatformOwner={isPlatformOwner}
          myRole={activeCompanyId === company?.id ? overview?.company_role : ""}
          onChanged={load}
        />
      )}

      {canManage && activeCompanyId && <CompanyAuditPanel companyId={activeCompanyId} />}
    </div>
  );
}