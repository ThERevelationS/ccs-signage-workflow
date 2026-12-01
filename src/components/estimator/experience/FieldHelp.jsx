import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEstimatorMode } from "./useEstimatorMode";
import { getFieldHelp } from "./fieldHelp";

// Guided-mode ⓘ affordance next to expert fields. Renders nothing in Pro mode
// or when the registry has no entry for the id.
export default function FieldHelp({ id }) {
  const { isGuided } = useEstimatorMode();
  const help = getFieldHelp(id);
  if (!isGuided || !help) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button"
          aria-label={`What is ${help.label}?`}
          title="What is this?"
          className="inline-flex items-center justify-center w-4 h-4 ml-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 align-middle"
        >
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 text-xs" side="top" align="start">
        <p className="font-semibold text-slate-800">{help.label}</p>
        {help.plain && <p className="mt-1 text-slate-600">{help.plain}</p>}
        {help.what && <p className="mt-1 text-slate-500">{help.what}</p>}
        {help.typical && (
          <p className="mt-1.5 text-slate-500">
            <span className="font-medium text-slate-700">Typical:</span> {help.typical}
            {help.safeDefault && <span className="text-emerald-600"> — safe to leave as-is</span>}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
