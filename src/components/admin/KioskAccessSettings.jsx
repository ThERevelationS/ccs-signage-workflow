import { useCallback, useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/components/auth/EmailGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, ShieldCheck, AlertTriangle } from "lucide-react";
import KioskPolicyEditor from "@/components/admin/KioskPolicyEditor";
import KioskDeviceList from "@/components/admin/KioskDeviceList";
import { DEFAULT_KIOSK_OPERATIONS, DEFAULT_KIOSK_PAGES } from "@/components/kiosk/kioskClient";

const emptyPolicy = () => ({
  name: "Shop floor kiosk",
  allowed_pages: [...DEFAULT_KIOSK_PAGES],
  allowed_operations: [...DEFAULT_KIOSK_OPERATIONS],
  status: "active",
});

const call = async (payload) => {
  const res = await base44.functions.invoke("kioskAction", payload);
  const body = res?.data || res;
  if (body?.error) throw new Error(body.error);
  return body;
};

// Full kiosk control: the policy (what a kiosk may show and do), the devices
// that carry it, and the company record the policy belongs to.
export default function KioskAccessSettings() {
  const { sessionToken } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [policy, setPolicy] = useState(emptyPolicy);
  const [saved, setSaved] = useState(emptyPolicy);
  const [devices, setDevices] = useState([]);
  const [company, setCompany] = useState({ name: "", status: "active" });
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [flash, setFlash] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await call({ action: "getSetup", session_token: sessionToken });
      const next = { ...emptyPolicy(), ...(data.policy || {}) };
      setPolicy(next);
      setSaved(next);
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      setCompany(data.company || { name: "", status: "active" });
    } catch (e) {
      setError(e.message || "Kiosk settings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => { load(); }, [load]);

  const savePolicy = async () => {
    setSaving(true);
    setError("");
    try {
      const data = await call({ action: "savePolicy", session_token: sessionToken, policy });
      const next = { ...policy, ...(data.policy || {}) };
      setPolicy(next);
      setSaved(next);
      setFlash("Kiosk policy saved. Devices pick it up within two minutes.");
    } catch (e) {
      setError(e.message || "The kiosk policy could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const saveCompany = async () => {
    setSaving(true);
    setError("");
    try {
      const data = await call({ action: "saveCompany", session_token: sessionToken, company });
      setCompany(data.company || company);
      setFlash("Company record saved.");
    } catch (e) {
      setError(e.message || "The company record could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const deviceAction = async (action, device, extra = {}) => {
    setBusyId(action === "issueDevice" ? "issue" : device?.id || "");
    setError("");
    try {
      const data = await call({ action, session_token: sessionToken, device_id: device?.id, ...extra });
      if (Array.isArray(data.devices)) setDevices(data.devices);
      else await load();
      if (action === "revokeDevice") setFlash("Device revoked. It can no longer use the app.");
      return data;
    } catch (e) {
      setError(e.message || "That device change could not be applied.");
      return null;
    } finally {
      setBusyId("");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading kiosk settings…
      </div>
    );
  }

  const dirty = JSON.stringify(policy) !== JSON.stringify(saved);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Kiosk access</h2>
            <p className="mt-1 text-sm text-slate-600">
              Kiosk devices run without a personal sign-in and stay signed in until you revoke them. Each device
              can only open the screens and actions enabled below — everything else is refused by the server, not
              just hidden.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {flash && !error && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{flash}</div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <KioskPolicyEditor
          draft={policy}
          onChange={setPolicy}
          onSave={savePolicy}
          saving={saving}
          dirty={dirty}
        />
        <div className="mt-4 flex items-center gap-3">
          <Button onClick={savePolicy} disabled={saving || !dirty} className="bg-slate-900 text-white hover:bg-slate-800">
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null} Save kiosk policy
          </Button>
          {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <KioskDeviceList
          devices={devices}
          busyId={busyId}
          onIssue={(label) => deviceAction("issueDevice", null, { label })}
          onRotate={(device) => deviceAction("rotateDevice", device)}
          onRevoke={(device) => deviceAction("revokeDevice", device)}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Company</h3>
        <p className="mt-1 text-xs text-slate-500">
          Kiosk policy belongs to this company. This is the groundwork for running separate companies on the app.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor="kiosk-company-name">Company name</Label>
            <Input
              id="kiosk-company-name"
              value={company.name || ""}
              onChange={(e) => setCompany({ ...company, name: e.target.value })}
              placeholder="Your company"
              maxLength={120}
            />
          </div>
          <Button onClick={saveCompany} disabled={saving} variant="outline">
            Save company
          </Button>
        </div>
      </div>
    </div>
  );
}