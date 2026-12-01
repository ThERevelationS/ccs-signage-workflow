/**
 * The estimate product/line names the scan matched to signs, shown so staff can
 * see exactly which products were found (Offices step and AI Plan step).
 */
export default function ScanProductsList({ products = [], label = "Signs Found In The Estimate" }) {
  const names = (products || []).filter(Boolean);
  if (!names.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <ul className="mt-1 space-y-0.5">
        {names.map((name, i) => (
          <li key={`${name}-${i}`} className="flex items-start gap-1.5 text-xs text-slate-800">
            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
            <span className="min-w-0 break-words">{name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}