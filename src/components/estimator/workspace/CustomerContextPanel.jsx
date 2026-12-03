import React, { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, User, FileText, Briefcase, ChevronDown, ChevronRight } from "lucide-react";

const clean = (v) => String(v ?? "").trim();
const money = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// X4-01: customer context side panel for EstimateDetail. Reads through the
// existing customer_workspace aggregate action — no new backend surface.
// Purely informational: tier, tax-exempt, warning flags, credit terms/limit,
// PO requirement, open balance, contacts by role, and the last 10 estimates
// and work orders with links. Renders nothing when the estimate has no
// customer linked.
export function CustomerContextView({ data, open, setOpen }) {
  const c = data.customer || {};
  const totals = data.totals || {};
  const contacts = Array.isArray(data.contacts) ? data.contacts : [];
  const estimates = (Array.isArray(data.estimates) ? data.estimates : []).slice(0, 10);
  const workOrders = (Array.isArray(data.work_orders) ? data.work_orders : []).slice(0, 10);
  const flags = Array.isArray(c.warning_flags) ? c.warning_flags.filter(Boolean) : [];
  const taxExempt = !!(c.tax_exempt || c.tax_exemption);
  const taxExpiry = clean(c.tax_exempt_expires) || clean(c.tax_exempt_expiration);
  const taxExpired = taxExpiry && taxExpiry < new Date().toISOString().slice(0, 10);

  return (
    <div className="clay-card p-3 mb-4 text-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 font-semibold text-left"
      >
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <User className="w-4 h-4 text-violet-600" />
        {clean(c.company_name) || "Customer"}
        {Number(totals.balance) > 0 && (
          <span className="ml-auto text-xs font-normal text-red-600 dark:text-red-400">
            {money(totals.balance)} open
          </span>
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-2">
          {(flags.length > 0 || taxExpired) && (
            <div className="flex flex-wrap gap-1">
              {flags.map((f) => (
                <Badge key={f} className="bg-red-100 text-red-700 border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800 text-xs">
                  <AlertTriangle className="w-3 h-3 mr-1" />{f.replace(/_/g, " ")}
                </Badge>
              ))}
              {taxExpired && (
                <Badge className="bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 text-xs">
                  tax exempt expired {taxExpiry}
                </Badge>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
            {clean(c.pricing_tier) && (
              <div><span className="text-gray-500 dark:text-slate-400">Tier:</span> {clean(c.pricing_tier)}</div>
            )}
            <div>
              <span className="text-gray-500 dark:text-slate-400">Tax:</span>{" "}
              {taxExempt ? `exempt${taxExpiry && !taxExpired ? ` until ${taxExpiry}` : ""}` : "taxable"}
            </div>
            {(clean(c.terms) || c.credit_terms_days) && (
              <div>
                <span className="text-gray-500 dark:text-slate-400">Terms:</span>{" "}
                {clean(c.terms) || `Net ${c.credit_terms_days}`}
              </div>
            )}
            {Number(c.credit_limit) > 0 && (
              <div><span className="text-gray-500 dark:text-slate-400">Credit limit:</span> {money(c.credit_limit)}</div>
            )}
            {c.po_required && (
              <div className="col-span-2 text-amber-700 dark:text-amber-300 font-medium">
                PO required{clean(c.po_required_note) ? ` — ${clean(c.po_required_note)}` : ""}
              </div>
            )}
          </div>

          {contacts.length > 0 && (
            <div className="text-xs">
              <div className="text-gray-500 dark:text-slate-400 font-medium mb-0.5">Contacts</div>
              {contacts.slice(0, 5).map((ct) => {
                const roles = Array.isArray(ct.contact_roles) && ct.contact_roles.length
                  ? ct.contact_roles.join(", ")
                  : clean(ct.role) || clean(ct.authority_role);
                return (
                  <div key={ct.id} className="flex gap-2">
                    <span>{clean(ct.name) || `${clean(ct.first_name)} ${clean(ct.last_name)}`.trim() || "Contact"}</span>
                    {roles && <span className="text-gray-400 dark:text-slate-500">· {roles.replace(/_/g, " ")}</span>}
                  </div>
                );
              })}
            </div>
          )}

          {(estimates.length > 0 || workOrders.length > 0) && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-gray-500 dark:text-slate-400 font-medium mb-0.5 flex items-center gap-1">
                  <FileText className="w-3 h-3" /> Estimates
                </div>
                {estimates.map((e) => (
                  <div key={e.id}>
                    <Link className="text-sky-700 dark:text-sky-300 hover:underline" to={createPageUrl(`EstimateDetail?id=${e.id}`)}>
                      #{e.estimate_number || "—"}
                    </Link>{" "}
                    <span className="text-gray-400 dark:text-slate-500">{clean(e.status)}{Number(e.quote_total) > 0 ? ` · ${money(e.quote_total)}` : ""}</span>
                  </div>
                ))}
              </div>
              <div>
                <div className="text-gray-500 dark:text-slate-400 font-medium mb-0.5 flex items-center gap-1">
                  <Briefcase className="w-3 h-3" /> Work orders
                </div>
                {workOrders.map((w) => (
                  <div key={w.id}>
                    <Link className="text-sky-700 dark:text-sky-300 hover:underline" to={createPageUrl(`MainWorkflow?wo=${w.id}`)}>
                      {clean(w.title) || `#${w.id?.slice(-6)}`}
                    </Link>{" "}
                    <span className="text-gray-400 dark:text-slate-500">{clean(w.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


// Container: loads the workspace aggregate and renders the pure view. Effects
// never run under SSR, which keeps the view independently testable.
export default function CustomerContextPanel({ customerId }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!customerId) { setData(null); return undefined; }
    setData(null);
    setFailed(false);
    (async () => {
      try {
        const res = await base44.functions.invoke("opportunityWorkspaceAction", {
          session_token: getSessionToken() || undefined,
          action: "customer_workspace",
          customer_id: customerId,
        });
        const payload = res?.data ?? res;
        if (!cancelled) {
          if (payload?.success) setData(payload);
          else setFailed(true);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [customerId]);

  if (!customerId || failed) return null;
  if (!data) {
    return (
      <div className="clay-card p-3 mb-4 text-xs text-gray-400 dark:text-slate-500">Loading customer context…</div>
    );
  }
  return <CustomerContextView data={data} open={open} setOpen={setOpen} />;
}
