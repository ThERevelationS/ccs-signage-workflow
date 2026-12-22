import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { MailCheck, MailWarning, Loader2 } from "lucide-react";

const VIEWS = {
  sending: {
    title: "Sending setup link",
    description: "Requesting a fresh registration link for this employee.",
    Icon: Loader2,
  },
  success: {
    title: "Setup link sent",
    description: "A new registration email is on its way to this employee.",
    Icon: MailCheck,
  },
  error: {
    title: "Setup link not sent",
    description: "Nothing was sent, so this employee's access is unchanged.",
    Icon: MailWarning,
  },
};

export default function SetupFormResendDialog({ open, status, email, message, onClose }) {
  const view = VIEWS[status] || VIEWS.sending;
  const { Icon } = view;
  const failed = status === "error";
  const sending = status === "sending";
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !sending) onClose(); }}>
      <DialogContent hideClose={sending} className="max-w-md overflow-hidden rounded-2xl border-0 p-0 shadow-2xl">
        <div
          className={`px-6 pb-5 pt-7 ${
            failed
              ? "bg-gradient-to-br from-rose-50 via-white to-white"
              : "bg-gradient-to-br from-teal-50 via-white to-white"
          }`}
        >
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-2xl border bg-card shadow-sm ${
              failed ? "border-rose-200 text-rose-600" : "border-teal-200 text-teal-600"
            }`}
          >
            <Icon className={`h-6 w-6 ${sending ? "animate-spin" : ""}`} />
          </div>
          <DialogHeader className="mt-4 space-y-1 text-left">
            <DialogTitle className="text-xl font-semibold tracking-tight">{view.title}</DialogTitle>
            <DialogDescription className="leading-relaxed">
              {message || view.description}
            </DialogDescription>
          </DialogHeader>
        </div>

        {email && (
          <div className="space-y-1.5 border-t px-6 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Employee</p>
            <p className="truncate rounded-xl border bg-muted/40 px-3 py-2 text-sm font-medium">{email}</p>
          </div>
        )}

        <DialogFooter className="border-t bg-muted/30 px-6 py-4">
          <Button className="w-full sm:w-auto" disabled={sending} onClick={onClose}>
            {failed ? "Close" : "Done"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}