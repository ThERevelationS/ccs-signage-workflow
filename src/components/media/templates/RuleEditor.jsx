import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { testsFor, testTakesValue } from "@/lib/checklistModel";
import { parseMeasure } from "../editor/markup/measure";
import Pick from "./Pick";
import { EFFECTS, replaceAt, TEST_NAMES, without } from "./templateWords";

function TestValue({ item, value, onChange }) {
  if (item.kind === "yes_no") return <Pick label="Answer" className="w-28" value={value} onChange={onChange} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />;
  if (item.options) return <Pick label="Answer" className="w-44" value={value} onChange={onChange} options={item.options.filter((option) => option.trim()).map((option) => ({ value: option, label: option }))} />;
  if (item.kind === "measure") {
    return <Input aria-label="Measurement" className="h-11 w-32" defaultValue={value?.text || ""} placeholder={`4'-6"`} onBlur={(event) => { const text = event.target.value.trim(); const read = text && parseMeasure(text); onChange(read ? { text, ...read } : undefined); }} />;
  }
  return <Input type="number" step="any" aria-label="Number" className="h-11 w-28" value={value ?? ""} onChange={(event) => onChange(event.target.value === "" ? undefined : Number(event.target.value))} />;
}

// One sentence: when these answers are given, show, hide or require those parts.
export default function RuleEditor({ rule, sections, problem, onChange, onRemove }) {
  const items = sections.flatMap((section) => section.items);
  const asked = items.filter((item) => testsFor(item).length).map((item) => ({ value: item.id, label: item.title || "Untitled" }));
  const places = sections.flatMap((section) => [{ id: section.id, label: `Section: ${section.title || "Untitled"}` }, ...section.items.map((item) => ({ id: item.id, label: item.title || "Untitled" }))]);
  const set = (patch) => onChange({ ...rule, ...patch });
  const setTest = (place, test) => set({ when: replaceAt(rule.when, place, test) });
  const flip = (id) => set({ targets: rule.targets.includes(id) ? rule.targets.filter((one) => one !== id) : [...rule.targets, id] });
  const names = places.filter((place) => rule.targets.includes(place.id)).map((place) => place.label);
  return (
    <li className={`space-y-2 rounded-lg border bg-background p-3 text-sm ${problem ? "border-red-500" : ""}`}>
      {rule.when.map((test, place) => {
        const item = items.find((one) => one.id === test.item);
        return (
          <div key={place} className="flex flex-wrap items-center gap-2">
            {place === 0 ? <span className="w-12">When</span> : <Pick label="Combine with" className="w-20" value={rule.match} onChange={(match) => set({ match })} options={[{ value: "all", label: "and" }, { value: "any", label: "or" }]} />}
            <Pick label="Question" className="w-60 max-w-full" placeholder="a question" options={asked} value={test.item} onChange={(id) => setTest(place, { item: id, is: testsFor(items.find((one) => one.id === id))[0] })} />
            {item && <Pick label="Test" className="w-36" value={test.is} onChange={(is) => setTest(place, { item: test.item, is })} options={testsFor(item).map((is) => ({ value: is, label: TEST_NAMES[is] }))} />}
            {item && testTakesValue(test.is) && <TestValue item={item} value={test.value} onChange={(value) => setTest(place, { ...test, value })} />}
            {rule.when.length > 1 && <Button type="button" variant="ghost" size="icon" className="h-10 w-10" aria-label="Remove this condition" onClick={() => set({ when: without(rule.when, place) })}><X /></Button>}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        <Pick label="What happens" className="w-28" value={rule.then} onChange={(then) => set({ then })} options={EFFECTS} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" className="h-11 max-w-full"><span className="truncate">{names.length ? names.join(", ") : "Choose what"}</span></Button></DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-80 overflow-y-auto">
            {places.map((place) => <DropdownMenuCheckboxItem key={place.id} className="min-h-10" checked={rule.targets.includes(place.id)} onSelect={(event) => event.preventDefault()} onCheckedChange={() => flip(place.id)}>{place.label}</DropdownMenuCheckboxItem>)}
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="ml-auto flex gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-10" onClick={() => set({ when: [...rule.when, { item: "", is: "is" }] })}><Plus />Condition</Button>
          <Button type="button" variant="ghost" size="sm" className="h-10 text-red-600" onClick={onRemove}>Remove rule</Button>
        </span>
      </div>
      {problem && <p role="alert" className="text-red-700 dark:text-red-400">{problem}</p>}
    </li>
  );
}