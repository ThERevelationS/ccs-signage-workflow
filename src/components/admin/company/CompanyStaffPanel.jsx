import { useCallback, useEffect, useState } from "react";
import { Loader2, MailPlus, ShieldCheck, UserMinus, UserPlus, Users } from "lucide-react";
import { companyAdmin, companyAdminError, companyRoleLabel } from "@/lib/companyAdminClient";
import { useAuth } from "@/components/auth/EmailGate";
import { useToast } from "@/components/ui/use-toast";

const roleOptionsFor = (isPlatformOwner, myRole) => {
  if (isPlatformOwner) return ["owner", "admin", "manager", "member"];
  if (myRole === "owner") return ["admin", "manager", "member"];
  return ["manager", "member"];
};

export default function CompanyStaffPanel({ companyId, isPlatformOwner, myRole, onChanged }) {
  const { currentUser } = useAuth();
  const { toast } = useToast();
  const [company, setCompany] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [invite, setInvite] = useState({ email: "", full_name: "", company_role: "member" });

  const myEmail = String(currentUser?.email || "").toLowerCase();
  const roleOptions = roleOptionsFor(isPlatformOwner, myRole);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const data = await companyAdmin("list_staff", { company_id: companyId });
      setCompany(data?.company || null);
      setStaff(data?.staff || []);
    } catch (error) {
      toast({ title: "Staff could not be loaded", description: companyAdminError(error), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [companyId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, action, payload, successTitle) => {
    setBusy(key);
    try {
      await companyAdmin(action, payload);
      await load();
      onChanged?.();
      toast({ title: successTitle });
      return true;
    } catch (error) {
      toast({ title: "Change not saved", description: companyAdminError(error), variant: "destructive" });
      return false;
    } finally {
      setBusy("");
    }
  };

  const submitInvite = async (event) => {
    event.preventDefault();
    const done = await run(
      "invite",
      "invite_staff",
      { company_id: companyId, ...invite },
      "Staff invited to this company",
    );
    if (done) setInvite({ email: "", full_name: "", company_role: "member" });
  };

  return (
    <section className="clay-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Users className="h-4 w-4 text-violet-600" />
          {company?.name ? `${company.name} staff` : "Company staff"}
        </h3>
        <span className="text-sm text-slate-500">{staff.length} people</span>
      </div>

      <form onSubmit={submitInvite} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1.2fr_1fr_auto_auto]">
        <input
          required
          type="email"
          value={invite.email}
          onChange={(event) => setInvite((previous) => ({ ...previous, email: event.target.value }))}
          placeholder="staff@company.com"
          className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={invite.full_name}
          onChange={(event) => setInvite((previous) => ({ ...previous, full_name: event.target.value }))}
          placeholder="Full name"
          className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={invite.company_role}
          onChange={(event) => setInvite((previous) => ({ ...previous, company_role: event.target.value }))}
          className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {roleOptions.map((role) => (
            <option key={role} value={role}>{companyRoleLabel(role)}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy === "invite" || !invite.email.trim()}
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-60"
        >
          {busy === "invite" ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailPlus className="h-4 w-4" />}
          Invite
        </button>
      </form>
      <p className="mt-2 text-xs text-slate-500">
        A person already working for another company cannot be invited here — one person, one company.
      </p>

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading staff…
        </div>
      ) : staff.length === 0 ? (
        <p className="p-4 text-sm text-slate-500">No staff in this company yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200">
          {staff.map((person) => {
            const isSelf = person.email === myEmail;
            const canEdit = !isSelf && !person.is_platform_owner;
            return (
              <li key={person.email} className="flex flex-wrap items-center justify-between gap-2 bg-white p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">
                    {person.full_name || person.email}
                    {isSelf && <span className="ml-2 text-xs font-medium text-slate-500">(you)</span>}
                  </p>
                  <p className="truncate text-xs text-slate-500">{person.email}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                      {person.is_platform_owner ? "Platform Owner" : companyRoleLabel(person.company_role)}
                    </span>
                    {person.is_deactivated && (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Deactivated</span>
                    )}
                  </div>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-2">
                    <select
                      value={person.company_role}
                      disabled={busy === `role-${person.email}` || person.is_platform_owner}
                      onChange={(event) =>
                        run(
                          `role-${person.email}`,
                          "update_staff_role",
                          { email: person.email, company_role: event.target.value },
                          "Company role updated",
                        )
                      }
                      className="min-h-9 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    >
                      {[person.company_role, ...roleOptions.filter((role) => role !== person.company_role)]
                        .map((role) => (
                          <option key={role} value={role}>{companyRoleLabel(role)}</option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        run(
                          `active-${person.email}`,
                          "set_staff_active",
                          { email: person.email, active: person.is_deactivated },
                          person.is_deactivated ? "Staff reactivated" : "Staff deactivated",
                        )
                      }
                      disabled={busy === `active-${person.email}`}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {busy === `active-${person.email}` ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : person.is_deactivated ? (
                        <UserPlus className="h-3.5 w-3.5" />
                      ) : (
                        <UserMinus className="h-3.5 w-3.5" />
                      )}
                      {person.is_deactivated ? "Reactivate" : "Deactivate"}
                    </button>
                  </div>
                )}
                {person.is_platform_owner && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                    <ShieldCheck className="h-3.5 w-3.5" /> Managed by the platform
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}