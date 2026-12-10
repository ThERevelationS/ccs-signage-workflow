import { Link, useLocation } from "react-router-dom";
import { Lock, ShieldAlert, Timer } from "lucide-react";
import { useKiosk } from "@/components/kiosk/KioskContext";
import { kioskPageForPath } from "@/components/kiosk/kioskClient";

// Second line of defence. The backend refuses disallowed reads and writes on
// its own; this keeps a kiosk device from ever reaching a screen it cannot use.
export default function KioskRouteGuard({ children }) {
  const { status, pages, deactivate } = useKiosk();
  const location = useLocation();

  if (status === "revoked") {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-red-900">Kiosk access revoked</h1>
          <p className="mt-2 text-sm text-red-800">
            This device is no longer authorized. An administrator can issue a new kiosk access key.
          </p>
          <Link to="/kiosk" className="mt-4 inline-block rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white">
            Open kiosk setup
          </Link>
          <button
            type="button"
            onClick={deactivate}
            className="mt-2 block w-full rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-800"
          >
            Use this computer without kiosk access
          </button>
        </div>
      </div>
    );
  }

  if (status !== "active") return <>{children}</>;

  const page = kioskPageForPath(location.pathname);
  if (pages.includes(page)) return <>{children}</>;

  const firstAllowed = pages[0];
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <Lock className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 text-lg font-bold text-slate-900">Not available on this kiosk</h1>
        <p className="mt-2 text-sm text-slate-600">
          This device is set up for a limited set of screens. Ask an administrator to enable “{page}” if it should be available here.
        </p>
        {firstAllowed && (
          <Link
            to={firstAllowed === "MyWorkflow" ? "/" : `/${firstAllowed}`}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            <Timer className="h-4 w-4" /> Go to {firstAllowed === "MyWorkflow" ? "My Workflow" : firstAllowed}
          </Link>
        )}
      </div>
    </div>
  );
}