import { Zap, ZapOff } from "lucide-react";

// Big, unmissable electrical toggle for the Offices step. The AI scan sets it
// for staff when the scanned signs need no power; staff can always override.
export default function ExcludeElectricalToggle({ checked, onChange, electricalCount = 0, autoDetected = false }) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 px-3 py-2.5 transition-colors ${
        checked ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white hover:border-purple-300"
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-purple-600"
      />
      <span className="min-w-0 flex-1">
        <span className={`flex flex-wrap items-center gap-1.5 text-sm font-bold ${checked ? "text-amber-900" : "text-gray-900"}`}>
          {checked ? <ZapOff className="h-4 w-4" /> : <Zap className="h-4 w-4 text-amber-500" />}
          Exclude Electrical
          {electricalCount > 0 && (
            <span className="rounded-full border border-amber-300 bg-amber-100 px-1.5 py-px text-[10px] font-bold text-amber-800">
              {electricalCount} electrical office{electricalCount === 1 ? "" : "s"}
            </span>
          )}
          {autoDetected && (
            <span className="rounded-full border border-sky-300 bg-sky-100 px-1.5 py-px text-[10px] font-bold text-sky-800">
              Set By The AI Scan
            </span>
          )}
        </span>
        <span className="mt-0.5 block text-[11px] leading-snug text-gray-600">
          {checked
            ? "Electrical offices are skipped — no electrical permit lines will be created. Uncheck if this job needs electrical sign work."
            : "Electrical offices are included. Check this when the signs need no wiring, power, or LED retrofit."}
        </span>
      </span>
    </label>
  );
}