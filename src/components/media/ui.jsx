// The few pieces shared by the full-screen photo tools.
import { forwardRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as AlertPrimitive from "@radix-ui/react-alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Menus opened from a full-screen tool need to sit above it.
export const ABOVE = "z-[80]";
export const DARK_MENU = `${ABOVE} border-neutral-700 bg-neutral-900 text-neutral-100`;
export const DARK_FIELD = "border-neutral-600 bg-neutral-800 text-neutral-100 placeholder:text-neutral-400 focus-visible:ring-violet-400";

export function FullScreen({ title, onClose, onEscape, className, style, children }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          style={style}
          onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }}
          onInteractOutside={(event) => event.preventDefault()}
          onEscapeKeyDown={onEscape}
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
      aria-pressed={active}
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