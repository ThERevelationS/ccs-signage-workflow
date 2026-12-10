import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";
import { KIOSK_OPERATIONS, KIOSK_PAGES } from "@/components/kiosk/kioskClient";

// Policy editor: which pages this company's kiosks may show, and which
// operations they may perform. Unchecked items are refused by the backend.
export default function KioskPolicyEditor({ draft, onChange, onSave, saving, dirty }) {
  const toggle = (field, value) => {
    const current = Array.isArray(draft[field]) ? draft[field] : [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    onChange({ ...draft, [field]: next });
  };

  const Row = ({ checked, label, hint, onToggle }) => (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
        checked ? "border-slate-900 bg-slate-900/[0.04]" : "border-slate-200 bg-white hover:bg-slate-50"
      }`}
    >
      <span className={`mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border ${checked ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`}>
        {checked && <Check className="h-3 w-3" />}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-slate-900">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900">Screens this kiosk can open</h3>
          <Badge variant="outline">{draft.allowed_pages?.length || 0} enabled</Badge>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Anything not selected is unreachable on the device, including by typing the address directly.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {KIOSK_PAGES.map((page) => (
            <Row
              key={page.value}
              checked={(draft.allowed_pages || []).includes(page.value)}
              label={page.label}
              hint={page.hint}
              onToggle={() => toggle("allowed_pages", page.value)}
            />
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">What they can do</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {KIOSK_OPERATIONS.map((op) => (
            <Row
              key={op.value}
              checked={(draft.allowed_operations || []).includes(op.value)}
              label={op.label}
              hint={op.hint}
              onToggle={() => toggle("allowed_operations", op.value)}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
        {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
        <Button onClick={onSave} disabled={saving || !dirty} className="bg-slate-900 text-white hover:bg-slate-800">
          {saving ? "Saving…" : "Save kiosk permissions"}
        </Button>
      </div>
    </div>
  );
}