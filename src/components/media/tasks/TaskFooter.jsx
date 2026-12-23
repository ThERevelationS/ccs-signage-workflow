import { Check, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function TaskFooter({ state, busy, onAsk, onFinish }) {
  const { task, lines, met, override, can } = state;
  const ready = met || Boolean(override);
  const missing = lines.filter((line) => !line.met).length;
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
      {!lines.length && !task.completed && can.change_needs && <Button variant="ghost" className="-ml-3 mr-auto h-11" onClick={onAsk}>Ask for proof</Button>}
      {!task.completed && !ready && <p className="mr-auto text-sm text-muted-foreground">{missing === 1 ? "1 thing is" : `${missing} things are`} still missing</p>}
      {task.completed ? (
        <Button variant="outline" className="h-11" disabled={busy} onClick={onFinish}>{busy ? <Loader2 className="animate-spin" /> : <RotateCcw />}Reopen</Button>
      ) : (
        <Button className="h-11 min-w-32 bg-violet-600 text-white hover:bg-violet-700" disabled={busy || !ready} onClick={onFinish}>{busy ? <Loader2 className="animate-spin" /> : <Check />}Mark done</Button>
      )}
    </div>
  );
}