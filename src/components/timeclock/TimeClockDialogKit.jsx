// One look for every Time Clock dialog: the same rounded card, gradient top
// strip, gradient icon tile, oversized primary action and quiet note box the
// self-reported Clock In screen uses. Tones only change the accent — never the
// structure — so all clock dialogs read as one family.
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const TONES = {
  amber: {
    content: "border-amber-200/80 from-amber-50/90 dark:border-amber-800 dark:from-amber-950/40",
    strip: "from-amber-400 via-orange-400 to-amber-500",
    tile: "from-amber-400 to-orange-500 shadow-amber-500/30",
    card: "border-amber-200/70 dark:border-amber-800/60",
    primary: "from-amber-500 to-orange-500 shadow-amber-500/30 hover:from-amber-600 hover:to-orange-600",
  },
  violet: {
    content: "border-violet-200/80 from-violet-50/90 dark:border-violet-800 dark:from-violet-950/40",
    strip: "from-violet-400 via-purple-400 to-violet-500",
    tile: "from-violet-400 to-purple-500 shadow-violet-500/30",
    card: "border-violet-200/70 dark:border-violet-800/60",
    primary: "from-violet-500 to-purple-500 shadow-violet-500/30 hover:from-violet-600 hover:to-purple-600",
  },
};

const toneOf = (tone) => TONES[tone] || TONES.amber;

const SECONDARY_TONES = {
  neutral: "border-slate-300 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800",
  amber: "border-amber-300 bg-white text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/40",
  emerald: "border-emerald-400 bg-white text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200 dark:hover:bg-emerald-950/40",
};

export function TimeClockDialogFrame({ tone = "amber", className = "", children, ...props }) {
  const t = toneOf(tone);
  return (
    <DialogContent
      className={`max-w-md overflow-visible rounded-3xl border bg-gradient-to-b via-white to-white p-0 shadow-2xl dark:via-slate-950 dark:to-slate-950 ${t.content} ${className}`}
      {...props}
    >
      <div className={`h-1.5 rounded-t-3xl bg-gradient-to-r ${t.strip}`} />
      <div className="p-6">{children}</div>
    </DialogContent>
  );
}

export function TimeClockDialogHeading({ icon: Icon, tone = "amber", title, description }) {
  const t = toneOf(tone);
  return (
    <DialogHeader>
      <div className="flex items-center gap-3">
        <div className={`rounded-2xl bg-gradient-to-br p-3 text-white shadow-lg ${t.tile}`}>
          <Icon className="h-6 w-6" />
        </div>
        <div>
          <DialogTitle className="text-xl">{title}</DialogTitle>
          {description && <DialogDescription className="mt-0.5">{description}</DialogDescription>}
        </div>
      </div>
    </DialogHeader>
  );
}

export function TimeClockCard({ tone = "amber", className = "", children }) {
  const t = toneOf(tone);
  return (
    <div className={`rounded-2xl border bg-white/80 p-4 shadow-sm dark:bg-slate-900/60 ${t.card} ${className}`}>
      {children}
    </div>
  );
}

// h-auto overrides the base Button's fixed height — with py-5 the fixed height
// clipped the label's descenders.
export function TimeClockPrimaryButton({ tone = "amber", busy = false, icon: Icon, children, className = "", disabled, ...props }) {
  const t = toneOf(tone);
  return (
    <Button
      type="button"
      disabled={disabled || busy}
      className={`h-auto w-full rounded-xl bg-gradient-to-r py-5 text-base font-bold text-white shadow-lg transition-[box-shadow,transform] duration-200 hover:shadow-xl motion-safe:active:scale-[0.98] ${t.primary} ${className}`}
      {...props}
    >
      {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : Icon ? <Icon className="mr-2 h-5 w-5" /> : null}
      {children}
    </Button>
  );
}

export function TimeClockSecondaryButton({ tone = "neutral", busy = false, icon: Icon, children, className = "", disabled, ...props }) {
  return (
    <Button
      type="button"
      variant="outline"
      disabled={disabled || busy}
      className={`h-auto w-full rounded-xl py-4 font-semibold shadow-sm transition-[background-color,color,transform] duration-150 motion-safe:active:scale-[0.98] ${SECONDARY_TONES[tone] || SECONDARY_TONES.neutral} ${className}`}
      {...props}
    >
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : Icon ? <Icon className="mr-2 h-4 w-4" /> : null}
      {children}
    </Button>
  );
}

export function TimeClockNote({ children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
      {children}
    </div>
  );
}

export function TimeClockDisplay({ tone = "amber", label, value, caption }) {
  return (
    <TimeClockCard tone={tone} className="text-center">
      <p className={`text-xs font-semibold uppercase tracking-wide ${tone === "violet" ? "text-violet-700 dark:text-violet-300" : "text-amber-700 dark:text-amber-300"}`}>
        {label}
      </p>
      <p className="mt-1 text-4xl font-black tabular-nums tracking-tight text-slate-900 dark:text-slate-50">
        {value}
      </p>
      {caption && <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">{caption}</p>}
    </TimeClockCard>
  );
}