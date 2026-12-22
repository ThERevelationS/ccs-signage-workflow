import { Button } from "@/components/ui/button";

// What the gallery shows when there are no photos to show.
export default function GalleryNotice({ icon: Icon, title, text, action, onAction, role = "status" }) {
  return (
    <div role={role} className="flex min-h-[45vh] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center">
      <Icon className="h-9 w-9 text-violet-500" aria-hidden="true" />
      <h2 className="text-base font-semibold">{title}</h2>
      {text && <p className="max-w-sm text-sm text-muted-foreground">{text}</p>}
      {action && <Button className="mt-2" variant="outline" onClick={onAction}>{action}</Button>}
    </div>
  );
}

export function GallerySkeleton() {
  return (
    <div role="status" aria-label="Loading photos" className="grid grid-cols-2 gap-2 pt-12 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-9">
      {Array.from({ length: 18 }, (_, index) => <div key={index} className="aspect-[5/4] animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />)}
    </div>
  );
}