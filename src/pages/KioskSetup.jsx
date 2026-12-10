import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KIOSK_KEY_STORAGE, kioskPageLabel } from "@/components/kiosk/kioskClient";

const readKey = () => {
  try { return localStorage.getItem(KIOSK_KEY_STORAGE) || ""; } catch { return ""; }
};
const writeKey = (value) => {
  try { localStorage.setItem(KIOSK_KEY_STORAGE, value); } catch {}
};
const clearKey = () => {
  try { localStorage.removeItem(KIOSK_KEY_STORAGE); } catch {}
};

// Public device-enrolment screen. It runs outside the app shell so a shared
// shop-floor computer can be set up once and then used with no personal login.
export default function KioskSetup() {
  const [key, setKey] = useState(readKey());
  const [state, setState] = useState({ status: readKey() ? "checking" : "idle", pages: [], device: null, message: "" });

  const check = async (value) => {
    if (!value) {
      setState({ status: "idle", pages: [], device: null, message: "" });
      return;
    }
    setState({ status: "checking", pages: [], device: null, message: "" });
    try {
      const res = await base44.functions.invoke("kioskAction", { action: "validate", kiosk_key: value });
      const data = res?.data || res;
      if (data?.active) {
        setState({ status: "active", pages: data.pages || [], device: data.device || null, message: "" });
        return;
      }
      if (data?.reason === "revoked") {
        setState({ status: "revoked", pages: [], device: data.device || null, message: data.message || "" });
        return;
      }
      setState({ status: "idle", pages: [], device: null, message: data?.message || "That access key is not valid." });
    } catch {
      setState({ status: "error", pages: [], device: null, message: "Kiosk access could not be checked. Try again." });
    }
  };

  useEffect(() => { check(readKey()); }, []);

  const activate = async (event) => {
    event.preventDefault();
    const value = String(key || "").trim();
    if (!value) return;
    writeKey(value);
    await check(value);
  };

  const forget = () => {
    clearKey();
    setKey("");
    setState({ status: "idle", pages: [], device: null, message: "" });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Kiosk setup</h1>
        <p className="mt-1 text-sm text-slate-600">
          This computer can run the time clock, approved screens and tasks without a personal sign-in.
        </p>

        {state.status === "active" ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <p className="text-sm font-semibold text-emerald-900">
                This device is set up{state.device?.label ? ` as “${state.device.label}”` : ""}.
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                It stays signed in until an administrator revokes it. Allowed screens:{" "}
                {state.pages.map(kioskPageLabel).join(", ") || "none"}.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild className="bg-slate-900 text-white hover:bg-slate-800">
                <Link to="/TimeClock">Open Time Clock</Link>
              </Button>
              <Button variant="outline" onClick={forget}>Remove from this device</Button>
            </div>
          </div>
        ) : state.status === "revoked" ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-red-200 bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-900">Kiosk access revoked</p>
              <p className="mt-1 text-xs text-red-800">
                An administrator turned this device off. Ask them for a new access key.
              </p>
            </div>
            <Button variant="outline" onClick={forget}>Clear this device</Button>
          </div>
        ) : (
          <form onSubmit={activate} className="mt-5 space-y-3">
            <label className="block text-sm font-medium text-slate-700" htmlFor="kiosk-key">
              Kiosk access key
            </label>
            <Input
              id="kiosk-key"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="kk_..."
              autoComplete="off"
              spellCheck={false}
            />
            {state.message && <p className="text-sm text-red-700">{state.message}</p>}
            <Button type="submit" disabled={state.status === "checking"} className="w-full bg-slate-900 text-white hover:bg-slate-800">
              {state.status === "checking" ? "Checking…" : "Set up this device"}
            </Button>
            <p className="text-xs text-slate-500">
              An administrator creates this key in Admin Settings → Kiosk Access.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}