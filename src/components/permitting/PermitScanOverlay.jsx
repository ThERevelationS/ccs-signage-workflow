import { AnimatePresence, motion } from "framer-motion";
import { Check, Loader2, Sparkles } from "lucide-react";

const stageIconClass = (i, active) => {
  if (doneStage(done)) return "";
};

// "Scanning order" overlay — shows staff exactly what the estimate scan is
// doing, in order, so a slow AI call never looks like a frozen dialog.
export default function PermitScanOverlay({ open, stages = [], active = 0, title = "Scanning The Estimate" }) {
  const total = stages.length || 1;
  const pct = Math.max(6, Math.min(100, Math.round(((active + 1) / total) * 100)));
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[3px]"
          role="status"
          aria-live="polite"
        >
          <motion.div
            initial={{ scale: 0.95, y: 10, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.97, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2.5 bg-gradient-to-r from-purple-600 to-sky-600 px-4 py-3 text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/20">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">{title}</p>
                <p className="text-[11px] text-white/80">Please wait — this usually takes a few seconds</p>
              </div>
            </div>
            <div className="p-3">
              <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-purple-100">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500"
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.4 }}
                />
              </div>
              <ol className="space-y-1.5">
                {stages.map((label, i) => {
                  const done = i < active;
                  const running = i === active;
                  return (
                    <li
                      key={label}
                      className={running
                        ? "flex items-center gap-2 rounded-lg bg-purple-50 px-2 py-1.5 text-xs font-semibold text-purple-900"
                        : "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-gray-500"}
                    >
                      {done ? (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : running ? (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-purple-600 text-white">
                          <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        </span>
                      ) : (
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-gray-200 text-[8px] font-bold text-gray-500">
                          {i + 1}
                        </span>
                      )}
                      <span className="min-w-0 truncate">{label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}