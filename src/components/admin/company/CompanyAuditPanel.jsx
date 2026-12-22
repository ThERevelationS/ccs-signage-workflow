import { useCallback, useEffect, useState } from "react";
import { History, Loader2 } from "lucide-react";
import { companyAdmin, companyAdminError } from "@/lib/companyAdminClient";

const ACTION_LABELS = {
  create: "Company created",
  update: "Company updated",
  appoint_owner: "Owner appointed",
  invite: "Staff invited",
  change_role: "Role changed",
  deactivate: "Staff deactivated",
  reactivate: "Staff reactivated",
  move: "Moved company",
  backfill: "Staff assigned",
};

export default function CompanyAuditPanel({ companyId }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError("");
    try {
      const data = await companyAdmin("audit_log", { company_id: companyId, limit: 40 });
      setEntries(data?.entries || []);
    } catch (loadError) {
      setError(companyAdminError(loadError));
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="clay-card p-5">
      <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <History className="h-4 w-4 text-violet-600" /> Company activity
      </h3>
      {loading ? (
        <div className="flex items-center gap-2 p-4 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading activity…
        </div>
      ) : error ? (
        <p className="p-3 text-sm text-rose-700">{error}</p>
      ) : entries.length === 0 ? (
        <p className="p-3 text-sm text-slate-500">No company changes recorded yet.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-slate-800">
                  {ACTION_LABELS[entry.action] || entry.action}
                  {entry.target_email ? ` · ${entry.target_email}` : ""}
                </p>
                <span className="text-xs text-slate-500">
                  {entry.at ? new Date(entry.at).toLocaleString() : ""}
                </span>
              </div>
              {entry.detail && <p className="mt-1 text-xs text-slate-600">{entry.detail}</p>}
              {entry.actor_email && <p className="mt-1 text-[11px] text-slate-400">by {entry.actor_email}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}