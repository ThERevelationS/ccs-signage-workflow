import { useCallback, useEffect, useState } from "react";
import { Building2, Loader2, Plus, Power, ShieldCheck, UserCog, Wand2 } from "lucide-react";
import { companyAdmin, companyAdminError } from "@/lib/companyAdminClient";
import { useToast } from "@/components/ui/use-toast";
import CreateCompanyDialog from "./CreateCompanyDialog";

// Platform-owner surface: every company, creation, first-owner appointment,
// suspension and the legacy backfill. Only a platform owner can reach this —
// the backend refuses every action below for anyone else.
export default function CompanyPlatformPanel({ selectedCompanyId, onSelectCompany, onChanged }) {
  const { toast } = useToast();
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await companyAdmin("list_companies");
      setCompanies(data?.companies || []);
    } catch (error) {
      toast({ title: "Companies could not be loaded", description: companyAdminError(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, action, payload, successTitle) => {
    setBusy(key);
    try {
      const data = await companyAdmin(action, payload);
      await load();
      onChanged?.();
      toast({ title: successTitle });
      return data;
    } catch (error) {
      toast({ title: "Change not saved", description: companyAdminError(error), variant: "destructive" });
      return null;
    } finally {
      setBusy("");
    }
  };

  const selected = companies.find((company) => company.id === selectedCompanyId) || null;

  return (
    <section className="clay-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Building2 className="h-4 w-4 text-violet-600" /> Companies
          </h3>
          <p className="text-sm text-slate-500">Create a company, then appoint its first owner.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => run("backfill", "backfill", {}, "Existing staff assigned to the default company")}
            disabled={busy === "backfill"}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {busy === "backfill" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            Assign unassigned staff
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700"
          >
            <Plus className="h-4 w-4" /> New company
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading companies…
        </div>
      ) : companies.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">No companies yet. Create the first one to get started.</p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
          {companies.map((company) => {
            const isSelected = company.id === selectedCompanyId;
            return (
              <li key={company.id} className={`flex flex-wrap items-center justify-between gap-3 p-3 ${isSelected ? "bg-violet-50" : "bg-white"}`}>
                <button
                  type="button"
                  onClick={() => onSelectCompany?.(company.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate font-semibold text-slate-900">
                    {company.name}
                    {company.is_default && (
                      <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        Default
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {company.staff_count} staff
                    {company.owner_emails?.length ? ` · owner ${company.owner_emails.join(", ")}` : " · no owner"}
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  {company.status === "suspended" && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Suspended</span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      run(
                        `status-${company.id}`,
                        "update_company",
                        { company_id: company.id, status: company.status === "suspended" ? "active" : "suspended" },
                        company.status === "suspended" ? "Company reactivated" : "Company suspended",
                      )
                    }
                    disabled={busy === `status-${company.id}`}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    {busy === `status-${company.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                    {company.status === "suspended" ? "Reactivate" : "Suspend"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserCog className="h-4 w-4 text-violet-600" /> Appoint an owner for {selected.name}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="email"
              value={ownerEmail}
              onChange={(event) => setOwnerEmail(event.target.value)}
              placeholder="owner@company.com"
              className="min-h-10 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={async () => {
                const done = await run(
                  "owner",
                  "set_company_owner",
                  { company_id: selected.id, email: ownerEmail },
                  "Company owner appointed",
                );
                if (done) setOwnerEmail("");
              }}
              disabled={busy === "owner" || !ownerEmail.trim()}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {busy === "owner" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Appoint owner
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            A person who already works for another company must be moved by you first — nobody can belong to two companies.
          </p>
        </div>
      )}

      <CreateCompanyDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={async () => {
          await load();
          onChanged?.();
        }}
      />
    </section>
  );
}