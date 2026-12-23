import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, Copy, Ellipsis, LayoutTemplate, Loader2, Play, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/use-toast";
import { templatesChanged, templatesKey } from "../checklists/checklistCache";
import GalleryNotice, { GallerySkeleton } from "../gallery/GalleryNotice";
import { errorText, mediaCall } from "../mediaClient";
import { useAsk } from "../ui";
import TemplateEditor from "./TemplateEditor";
import { STAGE_NAMES } from "./templateWords";

const STATUS = { active: ["In use", "text-emerald-700 dark:text-emerald-400"], draft: ["Draft", "text-muted-foreground"], archived: ["Archived", "text-amber-800 dark:text-amber-300"] };

function whenOf(template) {
  if (template.auto_when === "new") return "Adds itself to new jobs";
  if (template.auto_when === "stage") return `Adds itself at ${template.stages.map((stage) => STAGE_NAMES[stage]).join(", ")}`;
  return "Added by hand";
}

export default function TemplateLibrary() {
  const { data, error, refetch } = useQuery({ queryKey: templatesKey(), queryFn: () => mediaCall("templates") });
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState("");
  const { ask, dialog } = useAsk();

  const run = async (key, work, done) => {
    setBusy(key);
    try {
      const result = await work();
      await templatesChanged();
      if (done) toast({ title: done });
      return result;
    } catch (problem) {
      return void toast({ variant: "destructive", title: "That didn't work", description: errorText(problem) });
    } finally {
      setBusy("");
    }
  };
  const setStatus = (template, status) => run(template.id, () => mediaCall("template_status", { template_id: template.id, status }), status === "active" ? `${template.name} is in use` : `${template.name} is archived`);
  const copy = async (template) => {
    const made = await run(template.id, () => mediaCall("template_copy", { template_id: template.id, operation_id: crypto.randomUUID() }));
    if (made) setEditing(made.template.id);
  };
  const remove = async (template) => {
    const agreed = await ask({ title: `Delete ${template.name}?`, text: "Checklists already on jobs keep working. The template and its earlier versions are gone for good.", action: "Delete" });
    if (agreed) run(template.id, () => mediaCall("template_delete", { template_id: template.id }), "Template deleted");
  };
  const starters = () => run("starters", () => mediaCall("template_starters"), "Ready-made templates added");

  if (editing) return <TemplateEditor id={editing === "new" ? "" : editing} onClose={() => setEditing(null)} />;
  if (!data) return error ? <GalleryNotice role="alert" icon={TriangleAlert} title="Templates couldn't be loaded" text={errorText(error)} action="Try again" onAction={() => refetch()} /> : <GallerySkeleton />;
  const { templates, ready_made: ready } = data;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-end gap-2">
        {ready.length > 0 && <Button variant="outline" className="h-10" disabled={Boolean(busy)} title={ready.join(", ")} onClick={starters}>{busy === "starters" ? <Loader2 className="animate-spin" /> : <LayoutTemplate />}Add {ready.length} ready-made</Button>}
        <Button className="h-10 bg-violet-600 text-white hover:bg-violet-700" onClick={() => setEditing("new")}><Plus />New template</Button>
      </div>
      {!templates.length ? <GalleryNotice icon={LayoutTemplate} title="No templates yet" text={`Start with the ready-made ones: ${ready.join(", ")}. You can change every part of them.`} /> : (
        <ul className="divide-y rounded-xl border bg-background">
          {templates.map((template) => {
            const [word, tone] = STATUS[template.status];
            return (
              <li key={template.id} className="flex items-center gap-1 p-1">
                <button type="button" onClick={() => setEditing(template.id)} className="min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-violet-500">
                  <span className="font-medium">{template.name}</span><span className={`ml-2 text-xs ${tone}`}>{word}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[template.category, whenOf(template), `Version ${template.version}`].filter(Boolean).join(" · ")}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-11 w-11" disabled={busy === template.id} aria-label={`More for ${template.name}`}>{busy === template.id ? <Loader2 className="animate-spin" /> : <Ellipsis />}</Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {template.status !== "active" && <DropdownMenuItem className="min-h-10" onSelect={() => setStatus(template, "active")}><Play />Use this template</DropdownMenuItem>}
                    <DropdownMenuItem className="min-h-10" onSelect={() => copy(template)}><Copy />Make a copy</DropdownMenuItem>
                    {template.status === "active" && <DropdownMenuItem className="min-h-10" onSelect={() => setStatus(template, "archived")}><Archive />Archive</DropdownMenuItem>}
                    <DropdownMenuItem className="min-h-10 text-red-600" onSelect={() => remove(template)}><Trash2 />Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
        </ul>
      )}
      {dialog}
    </div>
  );
}