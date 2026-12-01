import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// Right-side drawer holding the estimate's history surfaces — opened from the
// header History button. Panels are composed by the caller so every existing
// prop (revision actions, refresh keys) passes through unchanged.
export default function EstimateHistoryDrawer({ open, onOpenChange, children }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-[640px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Estimate history</SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-3 pb-6">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
