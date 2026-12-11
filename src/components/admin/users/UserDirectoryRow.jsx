import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import UserQRCode from "@/components/timeclock/UserQRCode";
import { getAccessibleAdminGroups } from "@/components/admin/adminTabNavigation";
import {
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pencil,
  Scan,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";

const DAY = 86400000;

function daysSince(value) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return null;
  return Math.floor((Date.now() - time) / DAY);
}

const TONES = {
  neutral: "border-gray-200 bg-white/70 text-gray-500",
  good: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  bad: "border-red-200 bg-red-50 text-red-700",
};

function Chip({ tone = "neutral", title, children }) {
  return (
    <span title={title} className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** One person in the team directory: identity, the few status facts that matter, and actions. */
export default function UserDirectoryRow({
  user,
  roleBadge,
  accessSummary,
  selected,
  onSelect,
  previewOpen,
  onTogglePreview,
  sessions,
  onRevokeSession,
  onAccess,
  onEdit,
  onRemove,
  removeDisabled,
  onFaceEnroll,
  onPasswordReset,
  resetBusy,
  resetDisabled,
  onResendSetup,
  resendBusy,
  resendDisabled,
}) {
  const name = user.full_name || "No name set";
  const initial = (user.full_name || user.email || "?")[0].toUpperCase();

  const missing = [];
  if (!user.full_name) missing.push("name");
  if (!user.username) missing.push("username");
  if (!user.password_changed_at) missing.push("password");
  if (user.role === "admin" && !(accessSummary || "").trim()) missing.push("admin tabs");
  const setupDone = 4 - missing.length;

  const passwordDays = daysSince(user.password_changed_at);
  const activeDays = daysSince(user.last_login_at);
  const today = new Date().toISOString().slice(0, 10);
  const accessExpired = !!user.access_expires_on && user.access_expires_on < today;
  const certifications = (user.hr_data && typeof user.hr_data === "object" ? user.hr_data.certifications : null) || [];
  const expiringCerts = certifications.filter((cert) => {
    const match = String(cert).match(/exp\s+([\d-]{4,10})/i);
    if (!match) return false;
    const date = new Date(match[1]);
    return Number.isFinite(+date) && date < new Date(Date.now() + 60 * DAY);
  });

  return (
    <div className={`rounded-xl border transition-colors ${selected ? "border-purple-300 bg-purple-50/60" : "border-gray-200/70 bg-white/60 hover:bg-white"}`}>
      <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Checkbox
            checked={selected}
            onCheckedChange={(checked) => onSelect(checked === true)}
            aria-label={`Select ${user.full_name || user.email}`}
            className="mt-1"
          />
          <div
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
            style={{
              background: user.is_owner === true
                ? "linear-gradient(135deg, #F59E0B 0%, #B45309 100%)"
                : user.role === "admin"
                  ? "linear-gradient(135deg, #A855F7 0%, #7C3AED 100%)"
                  : "linear-gradient(135deg, #3B82F6 0%, #2563EB 100%)",
            }}
          >
            {initial}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-semibold text-gray-800">{name}</span>
              {roleBadge}
              {user.is_deactivated === true && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                  Deactivated
                </span>
              )}
            </div>
            <div className="truncate text-sm text-gray-500">
              {user.email}
              {user.username && <span className="ml-2 text-xs text-purple-600">@{user.username}</span>}
            </div>
            {user.reports_to && (
              <div className="text-[11px] text-gray-400">Reports to {user.reports_to}</div>
            )}

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {user.is_deactivated !== true && (
                <Chip tone={activeDays !== null && activeDays > 60 ? "warn" : "good"}
                  title={user.last_login_at ? `Last sign-in ${user.last_login_at.slice(0, 10)}` : "No sign-in recorded yet"}>
                  {activeDays === null ? "Never signed in" : activeDays === 0 ? "Active today" : `Active ${activeDays}d ago`}
                </Chip>
              )}
              <Chip tone={setupDone === 4 ? "good" : setupDone <= 1 ? "bad" : "warn"}
                title={missing.length ? `Missing: ${missing.join(", ")}` : "Account setup complete"}>
                Setup {setupDone}/4
              </Chip>
              {accessExpired ? (
                <Chip tone="bad" title={`Access expired ${user.access_expires_on}`}>Access expired</Chip>
              ) : user.access_expires_on ? (
                <Chip title="Access expiry date">Expires {user.access_expires_on}</Chip>
              ) : null}
              {passwordDays === null ? (
                <Chip tone="warn" title="No password-change date recorded">Password age unknown</Chip>
              ) : passwordDays > 90 ? (
                <Chip tone="warn" title={`Password last changed ${user.password_changed_at.slice(0, 10)}`}>
                  Password {passwordDays}d — rotate
                </Chip>
              ) : null}
              {user.has_face_enrollment && <Chip tone="good" title="Face ID enrolled">Face ID</Chip>}
              {expiringCerts.length > 0 && (
                <Chip tone="warn" title={expiringCerts.join(", ")}>
                  {expiringCerts.length} cert{expiringCerts.length === 1 ? "" : "s"} expiring
                </Chip>
              )}
            </div>

            {user.sales_roles && user.sales_roles.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {user.sales_roles.map((role) => (
                  <span key={role} className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[10px] text-gray-600">
                    {role}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-shrink-0 items-center justify-end gap-1.5">
          {onAccess && (
            <Button
              variant="outline"
              size="sm"
              onClick={onAccess}
              aria-label={`Edit pages access for ${user.full_name || user.email}`}
              title={accessSummary ? `Admin pages: ${accessSummary}` : "Admin page access"}
              className="h-8 gap-1 border-indigo-300 px-2 text-xs font-medium text-indigo-700"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Access
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onEdit}
            aria-label={`Edit ${user.full_name || user.email}`}
            className="h-8 gap-1 px-2 text-xs"
          >
            <Pencil className="h-3.5 w-3.5 text-blue-600" />
            Edit
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`More actions for ${user.full_name || user.email}`}>
                <MoreHorizontal className="h-4 w-4 text-gray-600" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
                Account
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={onFaceEnroll} className="gap-2">
                {user.has_face_enrollment ? <Scan className="h-4 w-4 text-green-600" /> : <Camera className="h-4 w-4 text-gray-500" />}
                {user.has_face_enrollment ? "Re-enroll Face ID" : "Enroll Face ID"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onPasswordReset} disabled={resetDisabled || resetBusy} className="gap-2">
                {resetBusy ? <Loader2 className="h-4 w-4 animate-spin text-purple-600" /> : <KeyRound className="h-4 w-4 text-purple-600" />}
                Send password reset
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onResendSetup} disabled={resendDisabled || resendBusy} className="gap-2">
                {resendBusy ? <Loader2 className="h-4 w-4 animate-spin text-teal-600" /> : <Send className="h-4 w-4 text-teal-600" />}
                Resend setup form
              </DropdownMenuItem>
              <div className="px-1 py-1" onSelect={(event) => event.preventDefault()}>
                <UserQRCode user={user} />
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onTogglePreview} className="gap-2">
                {previewOpen ? <EyeOff className="h-4 w-4 text-teal-600" /> : <Eye className="h-4 w-4 text-teal-600" />}
                {previewOpen ? "Hide access preview" : "Preview access"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={onRemove}
                disabled={removeDisabled}
                className="gap-2 text-red-700 focus:bg-red-50 focus:text-red-800"
              >
                <Trash2 className="h-4 w-4" />
                Remove user
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {previewOpen && (
        <div className="border-t border-gray-100 px-3 pb-3 pt-2">
          <p className="text-[11px] font-semibold text-gray-500">What {user.full_name || user.email} sees in Admin</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {user.role === "admin" ? (
              getAccessibleAdminGroups(true, user).flatMap((group) => group.tabs).map((tab) => (
                <span key={tab.value} className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] text-teal-800">
                  {tab.label}
                </span>
              ))
            ) : (
              <span className="text-[11px] text-gray-400">Not an admin — sees no admin tabs.</span>
            )}
          </div>
          <div className="mt-2 border-t border-gray-100 pt-2">
            <p className="text-[11px] font-semibold text-gray-500">Active sessions</p>
            {sessions?.loading ? (
              <p className="mt-1 text-[11px] text-gray-400">Loading…</p>
            ) : (sessions?.rows || []).length ? (
              <ul className="mt-1 space-y-1">
                {sessions.rows.map((session) => (
                  <li key={session.id} className="flex items-center justify-between gap-2 text-[10px] text-gray-600">
                    <span>
                      Signed in {session.created_at ? new Date(session.created_at).toLocaleDateString() : "—"} · expires {session.expires_at ? new Date(session.expires_at).toLocaleDateString() : "—"}
                    </span>
                    {session.revoked ? (
                      <span className="text-red-500">revoked</span>
                    ) : (
                      <Button type="button" variant="ghost" size="sm" onClick={() => onRevokeSession(session.id)}
                        className="h-5 px-1.5 text-[10px] text-red-600">Revoke</Button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[11px] text-gray-400">
                {sessions?.error ? "Could not load sessions." : "No active sessions recorded yet — rows appear after their next sign-in."}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}