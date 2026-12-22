import { Check, Download, Ellipsis, Eraser, ImageOff, Loader2, Maximize, Redo2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DARK_ITEM, DARK_MENU, ToolButton } from "../ui";

export default function EditorHeader({ title, doc, saving, canUndo, canRedo, onUndo, onRedo, onFit, onClear, onReset, onDownload, onCancel, onSave, children }) {
  return (
    <header className="flex items-center gap-0.5 px-2 pb-1 pt-[max(6px,env(safe-area-inset-top))]">
      <ToolButton icon={X} label="Cancel" hint="Esc" onClick={onCancel} disabled={saving} />
      <h2 className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h2>
      <ToolButton icon={Undo2} label="Undo" hint="Ctrl Z" disabled={!canUndo || saving} onClick={onUndo} />
      <ToolButton icon={Redo2} label="Redo" hint="Ctrl Shift Z" disabled={!canRedo || saving} onClick={onRedo} />
      <ToolButton icon={Maximize} label="Fit to screen" hint="0" onClick={onFit} className="max-md:hidden" />
      {children}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><ToolButton icon={Ellipsis} label="More" disabled={saving} /></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className={DARK_MENU}>
          <DropdownMenuItem className={`${DARK_ITEM} md:hidden`} onSelect={onFit}><Maximize />Fit to screen</DropdownMenuItem>
          <DropdownMenuItem className={DARK_ITEM} onSelect={onDownload}><Download />Download full size</DropdownMenuItem>
          <DropdownMenuItem className={DARK_ITEM} disabled={!doc.objects.length} onSelect={onClear}><Eraser />Clear all marks</DropdownMenuItem>
          <DropdownMenuItem className={DARK_ITEM} disabled={!doc.adjusted} onSelect={onReset}><ImageOff />Reset crop and adjustments</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button onClick={onSave} disabled={saving} className="ml-1 h-10 bg-violet-600 text-white hover:bg-violet-700">
        {saving ? <Loader2 className="animate-spin" /> : <Check />}{saving ? "Saving" : "Save"}
      </Button>
    </header>
  );
}