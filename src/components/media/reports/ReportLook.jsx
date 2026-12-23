import Choice from "../tasks/Choice";
import Toggle from "./Toggle";

const PAPER = [{ value: "portrait", label: "Portrait" }, { value: "landscape", label: "Landscape" }];
const COUNTS = [1, 2, 4, 6].map((value) => ({ value, label: String(value) }));
const SHOWN = [
  ["branding", "Logo and company details"],
  ["job_info", "Customer and job details"],
  ["descriptions", "Photo descriptions"],
  ["dates", "Dates and times"],
  ["names", "Staff names"],
];

export default function ReportLook({ look, company, onChange }) {
  return (
    <section aria-label="How it looks" className="h-fit space-y-4 rounded-xl border bg-background p-4 text-sm">
      <div><p className="mb-1.5 font-medium">Page</p><Choice label="Page" options={PAPER} value={look.orientation} onChange={(orientation) => onChange({ orientation })} /></div>
      <div><p className="mb-1.5 font-medium">Photos per page</p><Choice label="Photos per page" options={COUNTS} value={look.per_page} onChange={(per_page) => onChange({ per_page })} /></div>
      <div>
        <p className="font-medium">Print</p>
        <div className="divide-y">{SHOWN.map(([key, label]) => <Toggle key={key} label={label} checked={look[key]} onChange={(on) => onChange({ [key]: on })} />)}</div>
        {look.branding && (
          <p className="border-t pt-3 text-muted-foreground">
            Prints as {company.name}{company.logo_url ? ", with your logo" : ", without a logo"}.
            {company.from_quotes && <> These come from <a href="/QuoteSettings" target="_blank" rel="noreferrer" className="font-medium text-violet-700 underline underline-offset-2 dark:text-violet-300">Quote Defaults</a>.</>}
          </p>
        )}
      </div>
    </section>
  );
}