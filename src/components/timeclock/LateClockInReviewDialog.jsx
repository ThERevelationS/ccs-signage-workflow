import { useEffect, useState } from "react";
import { AlertTriangle, Clock3, LogIn, ShieldCheck } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  TIME_CLOCK_COMPANY_TIME_LABEL,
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

export default function LateClockInReviewDialog({
  open,
  userName,
  review,
  busy = false,
  error = "",
  onRecoverMissedClockIn,
  onClockInNow,
  onCancel,
}) {
  const [claimedClockIn, setClaimedClockIn] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (open) {
      setClaimedClockIn("");
      setLocalError("");
    }
  }, [open, review?.detected_at]);

  const submitRecovery = async () => {
    setLocalError("");
    const parsed = parseCompanyDateTimeInput(claimedClockIn);
    if (!parsed.ok) {
      setLocalError(parsed.error || `Enter the date and time you actually arrived in ${TIME_CLOCK_COMPANY_TIME_LABEL}.`);
      return;
    }
    try {
      await onRecoverMissedClockIn(parsed.iso);
    } catch (err) {
      setLocalError(err?.message || "The missed Clock In was not confirmed.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel?.(); }}>
      <TimeClockDialogFrame
        className="max-w-xl"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <div className="mb-5">
          <TimeClockDialogHeading
            icon={Clock3}
            title="Before you Clock Out…"
            description={`It is after 3:00 PM and the Time Clock shows no active shift for ${userName || "you"}. Did you work earlier today and forget to Clock In?`}
          />
        </div>

        <div className="space-y-5">
          <TimeClockCard>
            <div className="flex items-center gap-2 font-semibold text-amber-950 dark:text-amber-100">
              <AlertTriangle className="h-4 w-4" />
              Yes — I forgot to Clock In
            </div>
            <Label htmlFor="missed-clock-in-time" className="mt-3 block text-sm font-semibold text-slate-800 dark:text-slate-100">
              What time did you actually arrive today? ({TIME_CLOCK_COMPANY_TIME_LABEL})
            </Label>
            <CcsDateTimeField
              value={claimedClockIn}
              onChange={(e) => {
                setClaimedClockIn(e.target.value);
                setLocalError("");
              }}
              disabled={busy}
              min={new Date(new Date().setHours(0, 0, 0, 0))}
              max={new Date()}
              id="missed-clock-in-time"
              className="mt-2"
            />
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Enter the actual shop/company arrival time in {TIME_CLOCK_COMPANY_TIME_LABEL}. We will reconstruct the missing start from your answer, mark the shift Needs Review, keep a full audit record,
              and take you directly to the normal Clock Out screen so you can reconcile lunch and job time.
            </p>
            <TimeClockPrimaryButton
              icon={ShieldCheck}
              busy={busy}
              onClick={submitRecovery}
              disabled={!claimedClockIn}
              className="mt-4"
            >
              Restore my Clock In &amp; Continue to Clock Out
            </TimeClockPrimaryButton>
          </TimeClockCard>

          <TimeClockCard className="border-emerald-200/70 dark:border-emerald-800/60">
            <div className="font-semibold text-emerald-900 dark:text-emerald-100">No — I am actually starting work now</div>
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
              Use the current server time as a normal Clock In. No earlier time will be added.
            </p>
            <TimeClockSecondaryButton
              tone="emerald"
              icon={LogIn}
              busy={busy}
              onClick={onClockInNow}
              className="mt-4"
            >
              Clock In now
            </TimeClockSecondaryButton>
          </TimeClockCard>

          <TimeClockNote>
            The 3:00 PM check is based on company/server time, not the device clock. A reconstructed Clock In is never silently treated as manager-approved time.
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