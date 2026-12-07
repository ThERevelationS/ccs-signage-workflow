import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Plus } from "lucide-react";
import StatCards from "@/components/estimator/home/StatCards";
import FadeIn from "@/components/motion/FadeIn";
import RecentActivity from "@/components/estimator/home/RecentActivity";
import { fetchEstimateQueueBundle } from "@/components/queues/queueFeedClient";
import { getSessionUser } from "@/components/auth/EmailGate";
import { useEstimatorMode } from "@/components/estimator/experience/useEstimatorMode";
import { myWorkBuckets, expirationOf } from "@/components/estimator/home/myWorkModel";
import { InventoryRequestsHomeLink } from "@/components/masterInventory/InventoryRequestReview";

const BUCKETS = [
  { key: "drafts", label: "IN DRAFT", hint: "Finish and send", tone: "text-amber-600" },
  { key: "awaiting", label: "AWAITING APPROVAL", hint: "Sent, waiting on the customer", tone: "text-blue-600" },
  { key: "expiring", label: "EXPIRING SOON", hint: "Sent quotes expiring within 7 days", tone: "text-orange-600" },
  { key: "followups", label: "FOLLOW-UPS DUE", hint: "Follow-up date reached", tone: "text-violet-600" },
  { key: "ready_to_convert", label: "READY TO CONVERT", hint: "Approved, no work order yet", tone: "text-emerald-600" },
  { key: "sync_issues", label: "SYNC ISSUES", hint: "Pipeline sync pending", tone: "text-red-600" },
];

export default function SalesHome() {
  const { isGuided } = useEstimatorMode();
  const [me, setMe] = useState(null);
  const [mineOnly, setMineOnly] = useState(isGuided);
  const [estimates, setEstimates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => { Promise.resolve(getSessionUser()).then(setMe).catch(() => {}); }, []);
  useEffect(() => { setMineOnly(isGuided); }, [isGuided]);

  useEffect(() => {
    const load = async () => {
      try {
        const { estimates: rows } = await fetchEstimateQueueBundle();
        setEstimates(Array.isArray(rows) ? rows : []);
      } catch (err) {
        console.error("Sales Home estimates could not be loaded:", err);
        setLoadError(err?.message || "Estimates could not be loaded.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const buckets = useMemo(
    () => myWorkBuckets(estimates, { me: me || {}, mineOnly }),
    [estimates, me, mineOnly],
  );

  const counts = {
    active: estimates.filter((e) => e?.deleted !== true && !["archived", "cancelled"].includes(e.status)).length,
    sent: buckets.awaiting.count,
    approved: estimates.filter((e) => e?.deleted !== true && e.status === "approved").length,
    draft: buckets.drafts.count,
    syncIssues: buckets.sync_issues.count,
  };

  return (
    <div className="clay-scope min-h-full bg-gradient-to-br from-rose-50 to-orange-50">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-3">
        <FadeIn>
        <div className="bg-white px-4 py-3 flex items-center gap-2">
          <Bell className="w-4 h-4 text-emerald-600" />
          <h1 className="text-xs font-bold tracking-wide text-emerald-700">MY WORK</h1>
          <div className="ml-auto flex items-center gap-2">
            <div className="inline-flex rounded-sm border border-gray-300 overflow-hidden bg-gray-50 text-[10px] font-bold">
              {[["mine", "Mine"], ["everyone", "Everyone"]].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMineOnly(k === "mine")}
                  className={`h-[26px] px-3 ${mineOnly === (k === "mine") ? "bg-emerald-600 text-white" : "bg-white text-gray-600 hover:bg-gray-100"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Link
              data-tour="new-estimate"
              to="/NewAllInOneEstimate"
              className="inline-flex items-center gap-1 h-[26px] px-3 rounded-sm bg-red-600 text-white text-[10px] font-bold hover:bg-red-700"
            >
              <Plus className="w-3 h-3" /> New estimate
            </Link>
          </div>
        </div>
        </FadeIn>

        <StatCards counts={counts} />
        {me?.role === "admin" && <div className="flex"><InventoryRequestsHomeLink isAdmin /></div>}

        <FadeIn delay={0.06}>
        {loading ? (
          <div className="bg-white px-4 py-10 text-center text-sm text-slate-500">Loading your work…</div>
        ) : loadError ? (
          <div className="bg-white px-4 py-10 text-center text-sm text-red-600">{loadError}</div>
        ) : (
          <div data-tour="home-buckets" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BUCKETS.map(({ key, label, hint, tone }) => {
              const b = buckets[key];
              return (
                <div key={key} className="bg-white">
                  <div className="flex items-baseline justify-between px-4 py-2.5 border-b border-gray-100">
                    <div>
                      <div className={`text-[11px] font-bold tracking-wide ${tone}`}>{label}</div>
                      <div className="text-[10px] text-slate-500">{hint}</div>
                    </div>
                    <div className={`text-lg font-bold ${tone}`}>{b.count}</div>
                  </div>
                  {b.rows.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-slate-500">Nothing here.</div>
                  ) : (
                    <div className="divide-y divide-gray-50">
                      {b.rows.map((e) => (
                        <Link
                          key={e.id}
                          to={`/EstimateDetail?id=${e.id}`}
                          className="flex items-center gap-2 px-4 py-2 hover:bg-red-50/50"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] font-semibold text-gray-800 truncate">{e.project_name || e.estimate_number || "Estimate"}</div>
                            <div className="text-[10px] text-gray-500 truncate">
                              {e.client_name || "No customer"}
                              {key === "expiring" ? ` · expires ${expirationOf(e) || "—"}` : ""}
                              {key === "followups" && e.follow_up_date ? ` · follow-up ${e.follow_up_date}` : ""}
                            </div>
                          </div>
                          {e.estimate_number ? <span className="text-[10px] text-slate-500 flex-shrink-0">{e.estimate_number}</span> : null}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        </FadeIn>

        <FadeIn delay={0.12}>
        {loading ? (
          <div className="bg-white px-4 py-10 text-center text-sm text-slate-500">Loading activity…</div>
        ) : loadError ? null : (
          <RecentActivity estimates={estimates.filter((e) => e?.deleted !== true).slice(0, 25)} />
        )}
        </FadeIn>
      </div>
    </div>
  );
}
