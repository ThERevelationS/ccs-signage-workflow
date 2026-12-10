import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { KeyRound, MonitorSmartphone, RefreshCw, Ban } from "lucide-react";

const when = (value) => {
  if (!value) return "never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "never" : date.toLocaleString();
};

// Devices hold one revocable key each. A key is shown exactly once, at issue
// or rotation, and only its hash is stored server-side.
export default function KioskDeviceList({ devices, onIssue, onRotate, onRevoke, busyId }) {
  const [label, setLabel] = useState("");
  const [issued, setIssued] = useState(null);

  const issue = async () => {
    const result = await onIssue(label.trim() || "Kiosk device");
    if (result?.access_key) setIssued(result);
    setLabel("");
  };

  const rotate = async (device) => {
    const result = await onRotate(device);
    if (result?.access_key) setIssued(result);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">Set up a kiosk computer</h3>
        <p className="mt-1 text-xs text-slate-500">
          Create a key, then enter it once on the shop-floor computer at <span className="font-mono">/kiosk</span>. It stays
          signed in until you revoke it here.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Front counter tablet"
            maxLength={80}
          />
          <Button onClick={issue} disabled={busyId === "issue"} className="bg-slate-900 text-white hover:bg-slate-800">
            <KeyRound className="mr-1.5 h-4 w-4" /> {busyId === "issue" ? "Creating…" : "Create key"}
          </Button>
        </div>
        {issued && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <p className="text-xs font-semibold text-amber-900">
              Access key for “{issued.device?.label || label || "Kiosk device"}” — copy it now, it is not shown again.
            </p>
            <code className="mt-2 block break-all rounded bg-white px-2 py-1.5 font-mono text-xs text-slate-800">
              {issued.access_key}
            </code>
          </div>
        )}
      </div>

      <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {devices.length === 0 && (
          <p className="p-4 text-sm text-slate-500">No kiosk devices yet.</p>
        )}
        {devices.map((device) => {
          const revoked = device.device_status === "revoked";
          return (
            <div key={device.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <MonitorSmartphone className="h-4 w-4 text-slate-400" />
                  <span className="truncate text-sm font-medium text-slate-900">{device.label || "Kiosk device"}</span>
                  <Badge variant={revoked ? "destructive" : "secondary"}>{revoked ? "revoked" : "active"}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {device.key_preview ? `key ${device.key_preview}… · ` : ""}
                  last used {when(device.last_seen_at)}
                  {revoked && device.revoked_at ? ` · revoked ${when(device.revoked_at)}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => rotate(device)} disabled={busyId === device.id || revoked}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> New key
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onRevoke(device)}
                  disabled={busyId === device.id || revoked}
                  className="border-red-200 text-red-700 hover:bg-red-50"
                >
                  <Ban className="mr-1.5 h-3.5 w-3.5" /> Revoke
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}