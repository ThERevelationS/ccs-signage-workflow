// The few pieces shared by the full-screen photo tools.
import { forwardRef, useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as AlertPrimitive from "@radix-ui/react-alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Menus opened from a full-screen tool need to sit above it.
export const ABOVE = "z-[80]";
// And menus inside those windows above them in turn.
export const TOP = "z-[85]";
// A window that rises from the bottom edge on a phone.
export const SHEET = "max-h-[92vh] overflow-y-auto outline-none max-sm:bottom-0 max-sm:top-auto max-sm:translate-y-0 max-sm:rounded-t-2xl";
export const DARK_MENU = `${ABOVE} border-neutral-700 bg-neutral-900 text-neutral-100`;
export const DARK_ITEM = "min-h-10 focus:bg-neutral-800 focus:text-neutral-50";
export const DARK_FIELD = "select-text border-neutral-600 bg-neutral-800 text-neutral-100 placeholder:text-neutral-400 focus-visible:ring-violet-400";

const LAYERS = "[role=dialog],[role=alertdialog],[role=menu],[role=listbox]";
const TYPING = "input, textarea, select, video, [contenteditable=true], [role=slider]";

// onKey hears keys anywhere on the screen, except while someone is typing or a
// menu is open on top.
export function FullScreen({ title, onClose, onEscape, onKey, className, children }) {
  const content = useRef(null);
  const latest = useRef(onKey);
  latest.current = onKey;
  // Escape while typing only leaves the box, so nothing typed is lost.
  const escape = (event) => {
    const box = document.activeElement?.closest("input, textarea");
    if (!box) return onEscape?.(event);
    event.preventDefault();
    return box.blur();
  };
  useEffect(() => {
    const listen = (event) => {
      const layer = event.target.closest?.(LAYERS);
      if (event.defaultPrevented || (layer && layer !== content.current) || event.target.closest?.(TYPING)) return;
      latest.current?.(event);
    };
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          ref={content}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => { event.preventDefault(); content.current?.focus(); }}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={escape}
          className={cn("fixed inset-0 z-[70] flex select-none flex-col overflow-hidden bg-neutral-950 text-neutral-100 outline-none", className)}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const ToolButton = forwardRef(function ToolButton({ icon: Icon, label, hint, active, spin, className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={props.role ? undefined : active}
      title={hint ? `${label} (${hint})` : label}
      className={cn(
        "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2.5 text-sm font-medium text-neutral-200 transition-colors",
        "hover:bg-neutral-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 disabled:pointer-events-none disabled:opacity-40 md:h-10 md:min-w-10",
        active && "bg-violet-600 text-white hover:bg-violet-600",
        className,
      )}
      {...props}
    >
      {Icon && <Icon className={cn("h-5 w-5 shrink-0", spin && "animate-spin")} aria-hidden="true" />}
      {children}
    </button>
  );
});

// Asks before going on: `await ask({ title, text, action })` is true once the
// person agrees. Show `dialog` somewhere on the screen that asks.
export function useAsk() {
  const [question, setQuestion] = useState(null);
  const ask = (words) => new Promise((resolve) => { setQuestion({ words, resolve }); });
  const answer = (agreed) => { question.resolve(agreed); setQuestion(null); };
  return { ask, dialog: question && <Confirm {...question.words} onConfirm={() => answer(true)} onCancel={() => answer(false)} /> };
}

export function Confirm({ title, text, action, danger = true, onConfirm, onCancel }) {
  return (
    <AlertPrimitive.Root open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className="fixed inset-0 z-[90] bg-black/60" />
        <AlertPrimitive.Content className="fixed left-1/2 top-1/2 z-[91] w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-5 text-foreground shadow-xl">
          <AlertPrimitive.Title className="text-base font-semibold">{title}</AlertPrimitive.Title>
          <AlertPrimitive.Description className="mt-1.5 text-sm text-muted-foreground">{text}</AlertPrimitive.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertPrimitive.Cancel className={buttonVariants({ variant: "outline" })}>Cancel</AlertPrimitive.Cancel>
            <AlertPrimitive.Action onClick={onConfirm} className={buttonVariants({ variant: danger ? "destructive" : "default" })}>{action}</AlertPrimitive.Action>
          </div>
        </AlertPrimitive.Content>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}