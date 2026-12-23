// How much of what is required is there. Nothing is shown when nothing is.
export default function ProgressBar({ done, total }) {
  if (!total) return null;
  const share = Math.floor((done / total) * 100);
  return (
    <div className="flex items-center gap-3">
      <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Required items done" className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-[width] duration-500 ${done >= total ? "bg-emerald-600" : "bg-violet-600"}`} style={{ width: `${share}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">{done} of {total}</span>
    </div>
  );
}