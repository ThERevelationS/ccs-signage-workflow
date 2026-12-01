import { motion, AnimatePresence } from "framer-motion";
import { Check, Loader2, Sparkles } from "lucide-react";

/**
 * Staff-facing overlay shown while the linked estimate is scanned. Matches the
 * permit setup dialog's visual language: white card, slate borders, dark
 * progress bar, generous type.
 */
export default function PermitScanOverlay({
  open,
  stages = [],
  active = 0,
  title = "Scanning The Estimate",
  subtitle = "Reading the linked line items and proofs",
}) {
  const total = Math.max(stages.length, 1);
  const pct = Math.min(100, Math.round(((active + (open ? 0.5 : 0)) / total) * 100));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="permit-scan-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.99 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                  <Sparkles className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-base font-bold leading-tight text-slate-900">{title}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
                </div>
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <motion.div
                  className="h-full rounded-full bg-slate-900"
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                />
              </div>

              <ol className="mt-4 space-y-2.5">
                {stages.map((label, i) => {
                  const state = i < active ? "done" : i === active ? "running" : "todo";
                  return (
                    <li key={label} className="flex items-start gap-2.5">
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        state === "done" ? "bg-slate-900 text-white"
                        : state === "running" ? "bg-slate-100 text-slate-900 ring-1 ring-slate-300"
                        : "bg-slate-100 text-slate-400"}`}>
                        {state === "done" ? <Check className="h-3 w-3" />
                          : state === "running" ? <Loader2 className="h-3 w-3 animate-spin" />
                          : <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                      </span>
                      <span className={`text-sm ${state === "todo" ? "text-slate-400" : "font-medium text-slate-800"}`}>
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <p className="mt-4 text-xs text-slate-500">This closes on its own when the scan finishes.</p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}