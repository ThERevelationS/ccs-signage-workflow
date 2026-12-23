import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { TOP } from "../ui";

export default function Pick({ label, value, options, onChange, placeholder = "Choose", className }) {
  return (
    <Select value={value || ""} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn("h-11", className)}><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className={TOP}>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}