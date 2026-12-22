import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Section } from "./SettingsPieces";

const NAMES = {
  CompanyName: "Company", CustomerName: "Customer", CustomerID: "Customer ID", ProjectName: "Job title", ProjectID: "Job ID", ProjectNumber: "Project number", JobNumber: "Job number",
  Department: "Department", Year: "Year", Month: "Month", Day: "Day", MediaCategory: "Photos or Videos", OriginalName: "Original name", Time: "Time", Employee: "Who added it",
};

function Template({ id, label, note, value, tokens, onChange }) {
  const box = useRef(null);
  // Puts the field where the cursor is, then leaves the cursor just after it.
  const insert = (token) => {
    const from = box.current.selectionStart ?? value.length;
    const text = `{${token}}`;
    onChange(value.slice(0, from) + text + value.slice(box.current.selectionEnd ?? from));
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(from + text.length, from + text.length); });
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} ref={box} value={value} maxLength={300} onChange={(event) => onChange(event.target.value)} className="h-10 font-mono text-sm" aria-describedby={`${id}-note`} />
      <p id={`${id}-note`} className="text-xs text-muted-foreground">{note}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={`Fields for ${label.toLowerCase()}`}>
        {tokens.map((token) => <button key={token} type="button" title={`{${token}}`} onClick={() => insert(token)} className="min-h-8 rounded-md border px-2 text-xs hover:bg-accent">{NAMES[token] || token}</button>)}
      </div>
    </div>
  );
}

export default function NamingRules({ draft, folderTokens, fileTokens, onChange }) {
  return (
    <Section title="Folders and file names" text="Used in Google Drive and on the shop server. App storage has no folders to browse.">
      <Template id="photo-folder" label="Folder" note="Use / between folders. Anything a job doesn't have is left out." value={draft.folder_template} tokens={folderTokens} onChange={(folder_template) => onChange({ folder_template })} />
      <Template id="photo-file" label="File name" note="A short code is added to the end so two files never share a name." value={draft.file_template} tokens={fileTokens} onChange={(file_template) => onChange({ file_template })} />
    </Section>
  );
}