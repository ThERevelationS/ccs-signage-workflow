import { useEstimatorMode } from "./useEstimatorMode";

// Render gates for the Guided/Pro estimator experience.
export function ProOnly({ children }) {
  const { isPro } = useEstimatorMode();
  return isPro ? children : null;
}

export function GuidedOnly({ children }) {
  const { isGuided } = useEstimatorMode();
  return isGuided ? children : null;
}

const MODES = [
  { value: "guided", label: "Guided", title: "Guided mode — plain-language labels, field help, and a pre-send checklist." },
  { value: "pro", label: "Pro", title: "Pro mode — the full dense estimator surface, every control visible." },
];

export function EstimatorModeToggle() {
  const { mode, setMode, loaded } = useEstimatorMode();
  return (
    <div
      className="inline-flex items-stretch rounded-sm border border-slate-300 overflow-hidden"
      role="group"
      aria-label="Estimator mode"
      title="Guided = simplified, help-first. Pro = full controls."
    >
      {MODES.map((m) => {
        const active = mode === m.value;
        return (
          <button type="button"
            key={m.value}
            aria-pressed={active}
            title={m.title}
            disabled={!loaded}
            onClick={() => setMode(m.value)}
            className={`px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              active
                ? "bg-lime-200 text-slate-900"
                : "bg-white text-slate-500 hover:bg-slate-100"
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}
