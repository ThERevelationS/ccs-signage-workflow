import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function Section({ title, text, action, children }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title}</h3>
          {text && <p className="mt-0.5 max-w-2xl text-sm text-muted-foreground">{text}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// The list control can't hold an empty value, so "none" stands in for it.
export function Pick({ label, value, options, onChange, disabled }) {
  return (
    <Select value={value || "none"} onValueChange={(next) => onChange(next === "none" ? "" : next)} disabled={disabled}>
      <SelectTrigger aria-label={label} className="h-10"><SelectValue /></SelectTrigger>
      <SelectContent>
        {options.map((option) => <SelectItem key={option.value || "none"} value={option.value || "none"}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const named = (provider) => ({ value: provider.key, label: provider.connected ? provider.label : `${provider.label}, not connected` });
export const primaryChoices = (providers) => providers.filter((provider) => provider.primary && provider.available).map(named);
export const copyChoices = (providers, primary) => [{ value: "", label: "No second copy" }, ...providers.filter((provider) => provider.copy && provider.available && provider.key !== primary).map(named)];