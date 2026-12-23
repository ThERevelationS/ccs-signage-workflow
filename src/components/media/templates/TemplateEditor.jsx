import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/use-toast";
import { queryClientInstance as client } from "@/lib/query-client";
import { templateProblems } from "@/lib/checklistModel";
import { templateKey, templatesChanged } from "../checklists/checklistCache";
import { errorText, mediaCall } from "../mediaClient";
import { useAsk } from "../ui";
import { useMediaSetup } from "../useMediaSetup";
import ItemEditor from "./ItemEditor";
import RowTools from "./RowTools";
import RuleEditor from "./RuleEditor";
import TemplateSettings from "./TemplateSettings";
import { blankTemplate, moved, newItem, newRule, newSection, replaceAt, without } from "./templateWords";

function Form({ start, onClose }) {
  const { tags } = useMediaSetup();
  const [known, setKnown] = useState(start);
  const [draft, setDraft] = useState(() => start || blankTemplate());
  const [clean, setClean] = useState(() => JSON.stringify(draft));
  const [problems, setProblems] = useState({});
  const [state, setState] = useState({ busy: "", error: "" });
  const [operation_id] = useState(() => crypto.randomUUID());
  const { ask, dialog } = useAsk();
  const { sections, rules } = draft.definition;
  const change = (patch) => setDraft((now) => ({ ...now, ...patch }));
  const define = (patch) => setDraft((now) => ({ ...now, definition: { ...now.definition, ...patch } }));
  const setSection = (place, section) => define({ sections: replaceAt(sections, place, section) });

  const save = async (status) => {
    const found = status === "active" ? templateProblems(draft) : [];
    setProblems(Object.fromEntries(found.map(({ id, text }) => [id || "all", text])));
    if (found.length) return setState({ busy: "", error: found.length === 1 ? found[0].text : `${found.length} things need fixing before it can be used.` });
    setState({ busy: status, error: "" });
    try {
      const { template } = await mediaCall("template_save", { template: draft, status, ...(known ? { template_id: known.id, version: known.version } : { operation_id }) });
      setKnown(template);
      setDraft(template);
      setClean(JSON.stringify(template));
      client.removeQueries({ queryKey: templateKey(template.id) });
      templatesChanged();
      toast({ title: status === "active" ? `${template.name} is saved and in use` : "Draft saved" });
      return setState({ busy: "", error: "" });
    } catch (error) {
      return setState({ busy: "", error: errorText(error) });
    }
  };
  const leave = async () => {
    if (JSON.stringify(draft) === clean || await ask({ title: "Leave without saving?", text: "The changes to this template will be lost.", action: "Leave" })) onClose();
  };

  return (
    <div className="space-y-4 pb-24">
      <Button variant="ghost" className="-ml-2 h-10" onClick={leave}><ChevronLeft />All templates</Button>
      <TemplateSettings draft={draft} problems={problems} onChange={change} />
      {sections.map((section, place) => (
        <section key={section.id} aria-label={section.title || "Untitled section"} className="space-y-2 rounded-xl bg-muted/50 p-3">
          <div className="flex items-center gap-1">
            <Input className="h-11 bg-background text-base font-semibold" value={section.title} maxLength={120} placeholder="Section name" aria-label="Section name" onChange={(event) => setSection(place, { ...section, title: event.target.value })} />
            <RowTools name={section.title || "section"} onMove={(by) => define({ sections: moved(sections, place, by) })} onRemove={() => define({ sections: without(sections, place) })} />
          </div>
          <ul className="space-y-1.5">
            {section.items.map((item, spot) => (
              <ItemEditor
                key={item.id} item={item} tags={tags} problem={problems[item.id]} onChange={(next) => setSection(place, { ...section, items: replaceAt(section.items, spot, next) })}
                onMove={(by) => setSection(place, { ...section, items: moved(section.items, spot, by) })} onRemove={() => setSection(place, { ...section, items: without(section.items, spot) })}
              />
            ))}
          </ul>
          <div className="flex flex-wrap gap-1">{[["check", "Question"], ["photo", "Photo"], ["task", "Task"], ["note", "Instructions"]].map(([kind, label]) => <Button key={kind} variant="ghost" size="sm" className="h-10" onClick={() => setSection(place, { ...section, items: [...section.items, newItem(kind)] })}><Plus />{label}</Button>)}</div>
        </section>
      ))}
      <Button variant="outline" className="h-11 w-full" onClick={() => define({ sections: [...sections, newSection()] })}><Plus />Add section</Button>
      <section aria-label="Rules" className="space-y-2">
        <h3 className="font-semibold">Rules</h3>
        <p className="text-sm text-muted-foreground">Show, hide or require parts of the checklist depending on earlier answers.</p>
        <ul className="space-y-2">{rules.map((rule, place) => <RuleEditor key={rule.id} rule={rule} sections={sections} problem={problems[rule.id]} onChange={(next) => define({ rules: replaceAt(rules, place, next) })} onRemove={() => define({ rules: without(rules, place) })} />)}</ul>
        <Button variant="outline" className="h-11" onClick={() => define({ rules: [...rules, newRule()] })}><Plus />Add rule</Button>
      </section>
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-background p-3 shadow-lg max-md:bottom-[calc(76px+env(safe-area-inset-bottom))]">
        <p role={state.error ? "alert" : undefined} className={`mr-auto text-sm ${state.error ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{state.error || "Checklists already on jobs don't change."}</p>
        <Button variant="outline" className="h-11" disabled={Boolean(state.busy)} onClick={() => save("draft")}>{state.busy === "draft" && <Loader2 className="animate-spin" />}Save as draft</Button>
        <Button className="h-11 bg-violet-600 text-white hover:bg-violet-700" disabled={Boolean(state.busy)} onClick={() => save("active")}>{state.busy === "active" && <Loader2 className="animate-spin" />}Save and use</Button>
      </div>
      {dialog}
    </div>
  );
}

export default function TemplateEditor({ id, onClose }) {
  const { data, error, refetch } = useQuery({ queryKey: templateKey(id), queryFn: () => mediaCall("template_open", { template_id: id }), enabled: Boolean(id), staleTime: Infinity, gcTime: 0 });
  if (!id) return <Form onClose={onClose} />;
  if (error) return <div className="space-y-3 p-6 text-sm"><p role="alert">{errorText(error)}</p><Button variant="outline" onClick={() => refetch()}>Try again</Button> <Button variant="ghost" onClick={onClose}>Back</Button></div>;
  if (!data) return <Loader2 className="mx-auto my-16 h-7 w-7 animate-spin text-muted-foreground" aria-label="Opening the template" />;
  return <Form start={data.template} onClose={onClose} />;
}