import { Star } from "lucide-react";
import { CcsDateField, CcsTimeField } from "@/components/ui/ccs-date-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { TOP } from "../ui";

const YES_NO = [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }];
const MANY = 8;
const BUTTON = "min-h-11 rounded-lg border px-4 text-sm font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500 disabled:pointer-events-none";
const ON = "border-violet-600 bg-violet-600 text-white hover:bg-violet-600";

// Every answer is in view and one tap away. Tapping it again takes it back.
export function ButtonsAnswer({ item, value, disabled, labelId, onChange }) {
  const many = item.kind === "choices";
  const options = item.kind === "yes_no" ? YES_NO : (item.options || []).map((option) => ({ value: option, label: option }));
  const isOn = (option) => (many ? (value || []).includes(option) : value === option);
  const pick = (option) => {
    if (many) onChange(isOn(option) ? value.filter((one) => one !== option) : [...(value || []), option]);
    else onChange(isOn(option) ? null : option);
  };
  return (
    <div role="group" aria-labelledby={labelId} className={item.kind === "yes_no" ? "grid max-w-xs grid-cols-2 gap-2" : "flex flex-wrap gap-2"}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={isOn(option.value)} disabled={disabled} onClick={() => pick(option.value)} className={cn(BUTTON, isOn(option.value) ? ON : disabled && "opacity-50")}>{option.label}</button>
      ))}
    </div>
  );
}

export function ChoiceAnswer(props) {
  const { item, value, disabled, labelId, onChange } = props;
  if ((item.options || []).length <= MANY) return <ButtonsAnswer {...props} />;
  return (
    <Select value={value || ""} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger aria-labelledby={labelId} className="h-11 max-w-sm"><SelectValue placeholder="Choose one" /></SelectTrigger>
      <SelectContent className={TOP}>{item.options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
    </Select>
  );
}

export function RatingAnswer({ value, disabled, labelId, onChange }) {
  return (
    <div role="group" aria-labelledby={labelId} className="-ml-2 flex">
      {[1, 2, 3, 4, 5].map((score) => (
        <button key={score} type="button" aria-label={`${score} out of 5`} aria-pressed={value === score} disabled={disabled} onClick={() => onChange(value === score ? null : score)} className="grid h-11 w-11 place-items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
          <Star className={cn("h-7 w-7", score <= (value || 0) ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function WhenAnswer({ item, value, disabled, labelId, onChange }) {
  const Field = item.kind === "date" ? CcsDateField : CcsTimeField;
  return <div className="max-w-56"><Field value={value || ""} disabled={disabled} aria-labelledby={labelId} onChange={(event) => onChange(event.target.value || null)} className="!h-11 text-sm" /></div>;
}