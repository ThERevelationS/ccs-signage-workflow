import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

export default function SearchBox({ value, total, onChange }) {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => setText(value), [value]);

  // Waits for a pause in typing, so each letter isn't its own search.
  useEffect(() => {
    if (text.trim() === value) return undefined;
    const timer = setTimeout(() => latest.current(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text, value]);

  return (
    <div className="relative min-w-40 flex-1 md:max-w-72">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={total === null ? "Search photos" : `Search ${total.toLocaleString()} ${total === 1 ? "photo" : "photos"}`}
        aria-label="Search by customer, job, file name, description, tag or person"
        className="bg-background pl-8"
      />
    </div>
  );
}