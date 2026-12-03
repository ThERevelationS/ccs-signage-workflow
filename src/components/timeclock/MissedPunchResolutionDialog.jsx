import { useEffect, useState } from "react";
import { AlertTriangle, Clock3, ShieldCheck } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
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
  TimeClockSecondaryButton,
} from "@/components/timeclock/TimeClockDialogKit";

export default function MissedPunchResolutionDialog({
  open,
  entry,
  userName,
  resolution,
  busy = false,
  error = "",
  onMissedClockOut,
  onWorkedThrough,
  onCancel,
}) {
  const [claimedClockOut, setClaimedClockOut] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (open) {
      setClaimedClockOut("");
      setLocalError("");
    }
  }, [open, entry?.id]);

  const submitMissedClockOut = async (skipClockIn = false) => {
    setLocalError("");
    const parsed = parseCompanyDateTimeInput(claimedClockOut);
    if (!parsed.ok) {
      setLocalError(parsed.error || `Enter the date and time you actually stopped working in ${TIME_CLOCK_COMPANY_TIME_LABEL}.`);
      return;
    }
    try {
      await onMissedClockOut(parsed.iso, { skipClockIn });
    } catch (err) {
      setLocalError(err?.message || "The missed clock-out was not confirmed.");
    }
  };

  const validClockIn = entry?.clock_in && formatCompanyDateTime(entry.clock_in) !== "Invalid time";

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel?.(); }}>
      <TimeClockDialogFrame
        className="max-w-xl"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="mb-5">
          <TimeClockDialogHeading
            icon={AlertTriangle}
            title="Previous shift is still open"
            description="Before starting a new shift, tell us what happened so none of your worked time is silently lost."
          />
        </div>

        <div className="space-y-5">
          <TimeClockCard className="bg-white/90 dark:bg-slate-900/70">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Clock3 className="h-4 w-4" />
              {userName || "Employee"}
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Clocked in {validClockIn ? `${formatCompanyDateTime(entry.clock_in)} (${TIME_CLOCK_COMPANY_TIME_LABEL})` : "at an unavailable time"}.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              This window does not invent a clock-out time. Your response is recorded with a server timestamp and audit history.
            </p>
          </TimeClockCard>

          {resolution?.self_service_blocked && (
            <div className="rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
              <div className="font-semibold">Missed Clock Out needs manager help</div>
              <div className="mt-1 text-xs">{resolution.self_service_blocked_reason}</div>
              <div className="mt-2 text-xs">If you are actually still working this same continuous shift, you can still confirm that below.</div>
            </div>
          )}

          <TimeClockCard>
            <Label htmlFor="missed-clock-out-time" className="font-semibold text-slate-900 dark:text-slate-100">
              I forgot to Clock Out — when did you actually stop working? ({TIME_CLOCK_COMPANY_TIME_LABEL})
            </Label>
            <CcsDateTimeField
              value={claimedClockOut}
              onChange={(e) => { setClaimedClockOut(e.target.value); setLocalError(""); }}
              disabled={busy || resolution?.self_service_blocked}
              min={entry?.clock_in ? new Date(entry.clock_in) : undefined}
              max={new Date()}
              id="missed-clock-out-time"
              className="mt-2"
            />
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Enter the actual shop/company time in {TIME_CLOCK_COMPANY_TIME_LABEL}. This closes the old shift operationally and creates a manager-review correction for the time you enter.
            </p>
            <div className="mt-4 space-y-2">
              <TimeClockPrimaryButton
                icon={ShieldCheck}
                busy={busy}
                onClick={() => submitMissedClockOut(false)}
                disabled={!claimedClockOut || resolution?.self_service_blocked}
              >
                Save missed Clock Out &amp; Clock In now
              </TimeClockPrimaryButton>
              <TimeClockSecondaryButton
                tone="amber"
                busy={busy}
                onClick={() => submitMissedClockOut(true)}
                disabled={!claimedClockOut || resolution?.self_service_blocked}
              >
                Save missed Clock Out only — I'm done for now
              </TimeClockSecondaryButton>
            </div>
          </TimeClockCard>

          <TimeClockCard className="border-emerald-200/70 dark:border-emerald-800/60">
            <div className="font-semibold text-emerald-900 dark:text-emerald-100">No — I actually worked this whole time</div>
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
              Keep the original shift continuously open. No clock-out or replacement shift will be created.
            </p>
            <TimeClockSecondaryButton
              tone="emerald"
              busy={busy}
              onClick={onWorkedThrough}
              className="mt-4"
            >
              Keep my existing shift open
            </TimeClockSecondaryButton>
          </TimeClockCard>

          <TimeClockNote>
            Nothing is written as approved time. Your answer is saved with a server timestamp and a full audit trail for a manager to review.
          </TimeClockNote>

          {(localError || error) && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
              {localError || error}
            </div>
          )}
        </div>
      </TimeClockDialogFrame>
    </Dialog>
  );
}