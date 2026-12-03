import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Clock3, History, Pause, Play } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  TIME_CLOCK_COMPANY_TIME_LABEL,
  formatCompanyDateTime,
  parseCompanyDateTimeInput,
} from "@/components/timeclock/timeClockCompanyTime";
import { CcsDateTimeField } from "@/components/ui/ccs-date-field";
import {
  TimeClockCard,
  TimeClockDialogFrame,
  TimeClockDialogHeading,
  TimeClockNote,
  TimeClockPrimaryButton,
} from "@/components/timeclock/TimeClockDialogKit";
import dayjs from "dayjs";

export default function WorkPauseMenu({
  open,
  onClose,
  userName,
  paused = false,
  pausedSince = "",
  totalPausedMinutes = 0,
  canReportMissed = false,
  toggleDisabled = false,
  toggleBusy = false,
  toggleError = "",
  reportBusy = false,
  reportError = "",
  reportedMinutes = 0,
  onToggle,
  onReportMissed,
}) {
  const [showMissed, setShowMissed] = useState(false);
  const [startedInput, setStartedInput] = useState("");
  const [resumedInput, setResumedInput] = useState("");
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState("");
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    if (open) {
      setShowMissed(false);
      setStartedInput("");
      setResumedInput("");
      setNote("");
      setLocalError("");
      setConfirmText("");
    }
  }, [open]);

  useEffect(() => {
    if (reportedMinutes > 0) {
      setConfirmText(`Missed Work Pause saved: ${reportedMinutes} minute${reportedMinutes === 1 ? "" : "s"} recorded for this shift.`);
    }
  }, [reportedMinutes]);

  const submitMissed = async () => {
    setLocalError("");
    setConfirmText("");
    const started = parseCompanyDateTimeInput(startedInput);
    if (!started.ok) {
      setLocalError(started.error || `Enter a valid pause start in ${TIME_CLOCK_COMPANY_TIME_LABEL}.`);
      return;
    }
    const resumed = parseCompanyDateTimeInput(resumedInput);
    if (!resumed.ok) {
      setLocalError(resumed.error || `Enter a valid pause end in ${TIME_CLOCK_COMPANY_TIME_LABEL}.`);
      return;
    }
    try {
      await onReportMissed({ started_at: started.iso, resumed_at: resumed.iso, note: note.trim() });
      setStartedInput("");
      setResumedInput("");
      setNote("");
    } catch (err) {
      setLocalError(err?.message || "The missed Work Pause was not saved.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose?.(); }}>
      <TimeClockDialogFrame tone="violet" className="max-w-xl">
        <div className="mb-5">
          <TimeClockDialogHeading
            tone="violet"
            icon={Pause}
            title="Work Pause"
            description={`Pauses counted work time without clocking out for ${userName || "you"}. Separate from break and lunch.`}
          />
        </div>

        <div className="space-y-4">
          <TimeClockCard
            tone="violet"
            className={paused ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/20" : ""}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className={`font-semibold ${paused ? "text-emerald-900 dark:text-emerald-100" : "text-slate-800 dark:text-slate-100"}`}>
                  {paused ? "Work is paused" : "You are working"}
                </div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {paused && pausedSince ? `Paused since ${formatCompanyDateTime(pausedSince)}. ` : ""}
                  Paused earlier this shift: <span className="font-semibold">{Math.max(0, Number(totalPausedMinutes) || 0)} min</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggle}
                disabled={toggleDisabled || toggleBusy}
                className={`h-auto shrink-0 rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-md transition-[box-shadow,transform] duration-200 hover:shadow-lg motion-safe:active:scale-[0.98] disabled:opacity-50 ${paused
                  ? "bg-gradient-to-r from-emerald-500 to-teal-500 shadow-emerald-500/30 hover:from-emerald-600 hover:to-teal-600"
                  : "bg-gradient-to-r from-violet-500 to-purple-500 shadow-violet-500/30 hover:from-violet-600 hover:to-purple-600"}`}
              >
                <span className="inline-flex items-center gap-2">
                  {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                  {toggleBusy ? "Working…" : paused ? "Resume Work" : "Pause Work"}
                </span>
              </button>
            </div>
            {toggleError && <p className="mt-2 text-xs text-red-700 dark:text-red-300">{toggleError}</p>}
          </TimeClockCard>

          <div className="overflow-visible rounded-2xl border border-violet-200/70 bg-white/80 shadow-sm dark:border-violet-800/60 dark:bg-slate-900/60">
            <button
              type="button"
              onClick={() => { setShowMissed((v) => !v); setLocalError(""); }}
              className="flex w-full items-center justify-between gap-2 rounded-t-2xl px-4 py-3 text-left"
            >
              <span className="flex items-center gap-2 font-semibold text-violet-900 dark:text-violet-100">
                <History className="h-4 w-4" />
                Add a missed Work Pause
              </span>
              {showMissed ? <ChevronUp className="h-4 w-4 text-violet-500" /> : <ChevronDown className="h-4 w-4 text-violet-500" />}
            </button>

            {showMissed && (
              <div className="space-y-3 border-t border-violet-200/60 px-4 pb-4 pt-3 dark:border-violet-800/60">
                {!canReportMissed && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    Missed pauses can only be added while you are clocked in, working (not on break or paused), and Work Pause is enabled for you.
                  </p>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="missed-pause-start" className="text-xs font-semibold text-violet-900 dark:text-violet-100">
                      Pause started ({TIME_CLOCK_COMPANY_TIME_LABEL})
                    </Label>
                    <CcsDateTimeField
                      id="missed-pause-start"
                      value={startedInput}
                      onChange={(e) => { setStartedInput(e.target.value); setLocalError(""); }}
                      disabled={reportBusy || !canReportMissed}
                      max={dayjs().format("YYYY-MM-DD")}
                      presets={false}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="missed-pause-end" className="text-xs font-semibold text-violet-900 dark:text-violet-100">
                      Pause ended ({TIME_CLOCK_COMPANY_TIME_LABEL})
                    </Label>
                    <CcsDateTimeField
                      id="missed-pause-end"
                      value={resumedInput}
                      onChange={(e) => { setResumedInput(e.target.value); setLocalError(""); }}
                      disabled={reportBusy || !canReportMissed}
                      max={dayjs().format("YYYY-MM-DD")}
                      presets={false}
                      className="mt-1"
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="missed-pause-note" className="text-xs font-semibold text-violet-900 dark:text-violet-100">
                    Note (optional)
                  </Label>
                  <Input
                    id="missed-pause-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={reportBusy || !canReportMissed}
                    placeholder="e.g. Stepped away for a delivery"
                    className="mt-1 bg-white dark:bg-slate-900"
                  />
                </div>
                <TimeClockPrimaryButton
                  tone="violet"
                  icon={Clock3}
                  busy={reportBusy}
                  onClick={submitMissed}
                  disabled={!canReportMissed || !startedInput || !resumedInput}
                >
                  Save missed Work Pause
                </TimeClockPrimaryButton>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The pause must start after Clock In, end before now, and stay inside this shift. It counts as paused work time right away and is written to the audit trail.
                </p>
              </div>
            )}
          </div>

          {confirmText && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              {confirmText}
            </div>
          )}
          {(localError || reportError) && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
              {localError || reportError}
            </div>
          )}

          <TimeClockNote>
            Work Pause stops the counted work timer without ending your shift. Breaks and lunch stay separate and are tracked on the Clock Out screen.
          </TimeClockNote>
        </div>
      </TimeClockDialogFrame>
    </Dialog>
  );
}