import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { createAuthorizedUserAdmin } from "@/components/admin/authorizedUserAdminPersistence";
import { CcsDateField } from "@/components/ui/ccs-date-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertTriangle, CheckCircle2, Loader2, Mail, Send, ShieldCheck } from "lucide-react";

const EMPTY = { firstName: "", lastName: "", email: "", manager: "", expiry: "", role: "user" };

/**
 * InviteUserDialog
 * Creates the authorized staff account and sends the invitation email.
 * Everything happens inside the popup so the directory page stays clean.
 */
export default function InviteUserDialog({ open, onOpenChange, sessionToken, disabled, onInvited }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const inFlight = useRef(false);
  const owner = useRef(null);

  // The parent remounts this dialog on session change (key={sessionToken})
  // and UserManagement revokes every other owner reference there. A pending
  // invite continuation must lose its ownership the same way: without this,
  // the old session's onboarding and Smartsheet follow-ups would still fire
  // after the switch even though the dialog is gone.
  useEffect(() => () => {
    owner.current = null;
    inFlight.current = false;
  }, []);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));

  const reset = () => {
    setForm(EMPTY);
    setError("");
    setResult("");
  };

  const handleOpenChange = (next) => {
    if (busy) return;
    if (!next) reset();
    onOpenChange?.(next);
  };

  const handleInvite = async () => {
    if (inFlight.current || disabled || !sessionToken) return;
    if (!form.email.trim()) {
      setError("Enter the email address to invite.");
      return;
    }
    const token = sessionToken;
    const claim = { token };
    owner.current = claim;
    const owns = () => owner.current === claim;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setResult("");

    try {
      const email = form.email.trim().toLowerCase();
      const fullName = [form.firstName.trim(), form.lastName.trim()].filter(Boolean).join(" ");

      const inviteResult = await createAuthorizedUserAdmin({
        data: {
          email,
          full_name: fullName || null,
          role: form.role,
          reports_to: form.manager.trim() || null,
          access_expires_on: form.expiry || null,
          sales_roles: ["Task Assigned"],
          employment_type: "hourly",
          can_work_pause: false,
          can_self_approve_shifts: false,
          onboarding_complete: false,
        },
        sessionToken: token,
      });
      if (!owns()) return;
      if (inviteResult.status === "existing") {
        setError("That email is already authorized.");
        return;
      }

      try {
        const response = await base44.functions.invoke("onboardingAccountActionV2", {
          action: "issue_invite",
          session_token: token,
          target_email: email,
        });
        if (!owns()) return;
        const outcome = response?.data || response;
        if (!outcome?.success) throw new Error(outcome?.error || "Invitation email could not be sent.");
        setResult(`Invitation sent to ${email}.`);
      } catch (emailError) {
        if (!owns()) return;
        const message = emailError?.response?.data?.error || emailError?.data?.error || emailError?.message || "Invitation email could not be sent.";
        setResult(`Account created, but the invitation email failed: ${message}`);
      }

      // Order Form only: keep the Smartsheet Requestor list in step.
      if (!owns()) return;
      try {
        const contactResponse = await base44.functions.invoke("smartsheetSyncAction", {
          action: "order_requestor_contact_sync",
          session_token: token,
          user_email: email,
        });
        if (!owns()) return;
        const contactResult = contactResponse?.data || contactResponse;
        if (!contactResult?.success) {
          throw new Error(contactResult?.error || "Requestor contact update could not be verified.");
        }
        setResult((previous) => `${previous} Order requestor verified in Smartsheet.`);
      } catch (contactError) {
        if (!owns()) return;
        const detail = contactError?.response?.data?.error || contactError?.data?.error ||
          contactError?.message || "Could not verify the Smartsheet requestor dropdown.";
        setResult((previous) => `${previous} Order requestor sync needs attention: ${detail}`);
      }

      if (!owns()) return;
      setForm(EMPTY);
      onInvited?.();
    } catch (inviteError) {
      if (owns()) setError(inviteError?.message || "Failed to add user.");
    } finally {
      if (owns()) {
        owner.current = null;
        inFlight.current = false;
        setBusy(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="clay-card max-h-[90vh] overflow-y-auto border-none sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl" style={{ background: "linear-gradient(135deg, #C8F4E9 0%, #D4E9F7 100%)" }}>
              <Mail className="h-5 w-5 text-teal-700" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-gray-800">Invite a team member</DialogTitle>
              <DialogDescription className="text-sm text-gray-500">
                They receive an email invite and cannot open the app until they accept it.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label className="text-xs text-gray-500">First name</Label>
            <Input value={form.firstName} onChange={(e) => set({ firstName: e.target.value })}
              placeholder="John" className="mt-1" autoFocus />
          </div>
          <div>
            <Label className="text-xs text-gray-500">Last name</Label>
            <Input value={form.lastName} onChange={(e) => set({ lastName: e.target.value })}
              placeholder="Doe" className="mt-1" />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs text-gray-500">Email address</Label>
            <Input type="email" value={form.email}
              onChange={(e) => { set({ email: e.target.value }); setError(""); }}
              placeholder="colleague@company.com" className="mt-1" />
          </div>
          <div>
            <Label className="text-xs text-gray-500">Role</Label>
            <Select value={form.role} onValueChange={(role) => set({ role })}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="user">User</SelectItem>
                <SelectItem value="admin">Admin</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs text-gray-500">Reports to</Label>
            <Input value={form.manager} onChange={(e) => set({ manager: e.target.value })}
              placeholder="Manager name or email" className="mt-1" />
          </div>
          <div className="sm:col-span-2">
            <Label className="text-xs text-gray-500">Access expires (optional)</Label>
            <CcsDateField value={form.expiry} onChange={(e) => set({ expiry: e.target.value })}
              className="mt-1" aria-label="Access expiry date" />
          </div>
        </div>

        <div className="mt-1 flex items-start gap-2 rounded-xl border border-purple-100 bg-purple-50/70 px-3 py-2 text-xs text-purple-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-purple-600" />
          <span>Admins can open the Admin area. You can change roles, pages access and expiry later from the directory.</span>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {result && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{result}</span>
          </div>
        )}

        <div className="mt-2 flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => handleOpenChange(false)} disabled={busy}>
            {result ? "Close" : "Cancel"}
          </Button>
          <Button
            type="button"
            onClick={handleInvite}
            disabled={busy || disabled || !sessionToken}
            className="clay-button border-none text-gray-800"
            style={{ background: "linear-gradient(135deg, #C8F4E9 0%, #D4E9F7 100%)" }}
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
            {busy ? "Sending invite…" : "Send invitation"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}