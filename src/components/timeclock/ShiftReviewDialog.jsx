import { CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCompanyDateTime, TIME_CLOCK_COMPANY_TIME_LABEL } from "@/components/timeclock/timeClockCompanyTime";

// Preset manager review reasons — same vocabulary the correction review
// popup uses, so a manager records shift review reasons the same way.
const REASON_PRESETS = [
  "Verified with schedule",
  "Matches posted shift",
  "Corrected per employee attestation",
  "Insufficient documentation",
  "Conflicts with recorded punches",
  "Policy exception approved",
];

const CARD = "rounded-[13px] border border-[#d8e1ec] bg-white p-4 shadow-[0_3px_8px_rgba(30,41,59,0.05)]";
const BUTTON = "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[9px] border border-slate-300 bg-white px-[15px] py-[10px] text-[13px] font-semibold leading-[1.25] text-slate-600 shadow-[0_1px_2px_rgba(30,41,59,0.05)] transition-[background-color,color,border-color,box-shadow,transform] duration-150 hover:border-slate-400 hover:bg-slate-50 hover:shadow-[0_3px_8px_rgba(30,41,59,0.1)] active:translate-y-px focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-blue-600/25 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const PRIMARY_BUTTON = `${BUTTON} border-blue-600 bg-blue-600 text-white shadow-[0_3px_8px_rgba(37,99,235,0.2)] hover:border-blue-700 hover:bg-blue-700 hover:text-white hover:shadow-[0_5px_12px_rgba(37,99,235,0.25)]`;

// Manager shift review: the evidence column stays visible beside the decision
// column so timestamps, hours and review guidance never scroll out of sight.
export default function ShiftReviewDialog({
  entry,
  decision = "approve",
  note = "",
  onNoteChange,
  busy = false,
  error = "",
  retryMode = false,
  retryPayload = null,
  onConfirm,
  onClose,
}) {
  const approving = decision !== "reopen";
  const reopenBlocked = !approving && note.trim().length < 3;

  return (
    <Dialog open={!!entry} onOpenChange={(open) => { if (!open && !busy) onClose?.(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[900px] gap-0 border-slate-300 bg-slate-100 p-6 shadow-[0_18px_44px_rgba(30,41,59,0.14),0_3px_8px_rgba(30,41,59,0.07)] sm:rounded-[18px]">
        <style>{`
          @keyframes shiftReviewEnter {
            from { opacity: 0; transform: translateY(8px); }
            to { opacity: 1; transform: translateY(0); }
          }
          .shift-review-enter { animation: shiftReviewEnter 360ms cubic-bezier(.2,.8,.2,1) both; }
          @media (prefers-reduced-motion: reduce) { .shift-review-enter { animation-duration: 1ms; } }
        `}</style>
        {entry && (
          <div className="shift-review-enter grid gap-5 md:grid-cols-2">
            <section className="flex flex-col gap-4">
              <h2 className="m-0 flex items-center gap-2.5 text-xl font-semibold leading-tight tracking-tight text-slate-800">
                {approving
                  ? <CheckCircle2 className="h-[22px] w-[22px] flex-none text-blue-600" />
                  : <RotateCcw className="h-[22px] w-[22px] flex-none text-blue-600" />}
                {approving ? "Approve Completed Shift" : "Send Shift Back for Review"}
              </h2>

              <div className={CARD}>
                <p className="m-0 mb-[7px] text-[15px] font-semibold leading-snug text-slate-800">
                  {entry.user_name || entry.user_email}
                </p>
                <p className="m-0 text-[13px] leading-relaxed text-slate-500">
                  {entry.clock_in ? `${formatCompanyDateTime(entry.clock_in)} (${TIME_CLOCK_COMPANY_TIME_LABEL})` : "Unknown start"}
                  {entry.clock_out ? ` - ${formatCompanyDateTime(entry.clock_out)}` : ""}
                </p>
                <p className="m-0 mt-[5px] text-[13px] font-semibold text-slate-700">
                  {Number(entry.total_hours || 0).toFixed(2)} hours
                </p>
              </div>

              <div className="rounded-[13px] border border-blue-200 bg-blue-50 p-4 text-[13px] leading-relaxed text-blue-800">
                <p className="m-0">
                  {approving
                    ? "This records manager review of the completed shift. It does not finalize or lock a payroll period. Any later time correction automatically returns the shift to Needs Review."
                    : "This removes the current approval and marks the shift Needs Review. The prior approval remains preserved in the audit history."}
                </p>
              </div>
            </section>

            <section className="flex flex-col gap-4">
              {retryMode && retryPayload && (
                <div className="rounded-[13px] border border-amber-300 bg-amber-50 p-3 text-[13px] leading-relaxed text-amber-900">
                  <strong>Exact retry mode.</strong> The original shift version, decision, note, and request ID are frozen. This prevents a reload or second manager change from silently changing an interrupted request.
                </div>
              )}

              <div>
                <p className="m-0 mb-2.5 text-[11px] font-bold uppercase leading-snug tracking-[0.09em] text-slate-500">
                  Manager review reasons
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {REASON_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onNoteChange?.(note.trim() ? `${note.trim()} - ${preset}` : preset)}
                      disabled={busy || retryMode}
                      className="cursor-pointer rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors duration-150 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-blue-600/25 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <Label className="mb-2 block text-[13px] font-semibold text-slate-700">
                  Manager Note {!approving && <span className="text-red-600">*</span>}
                </Label>
                <Textarea
                  value={note}
                  onChange={(e) => onNoteChange?.(e.target.value)}
                  rows={3}
                  maxLength={500}
                  placeholder={approving ? "Optional review note" : "Explain why this shift needs review again."}
                  disabled={busy || retryMode}
                  className="min-h-[94px] resize-y rounded-[10px] border border-slate-300 bg-white px-[13px] py-3 text-[13px] leading-normal text-slate-700 shadow-[inset_0_1px_2px_rgba(30,41,59,0.04)] placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-blue-600/25 focus-visible:ring-offset-2"
                />
                <p className="m-0 mt-[7px] text-[11px] leading-normal text-slate-500">
                  {approving
                    ? "Optional. Approval identity and server timestamp are always audited."
                    : "Required when reopening an approved shift."}
                </p>
              </div>

              {error && (
                <div className="rounded-[13px] border border-red-200 bg-red-50 p-3 text-[13px] leading-relaxed text-red-800">{error}</div>
              )}

              <div className="mt-auto flex justify-end gap-2.5 pt-0.5">
                <button type="button" className={BUTTON} onClick={() => onClose?.()} disabled={busy}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={PRIMARY_BUTTON}
                  onClick={() => onConfirm?.()}
                  disabled={busy || reopenBlocked}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy ? "Saving..." : approving ? "Approve Shift" : "Mark Needs Review"}
                </button>
              </div>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}