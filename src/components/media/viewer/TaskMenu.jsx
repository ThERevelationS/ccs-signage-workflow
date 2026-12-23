import { ClipboardPlus, Eye, EyeOff, ListTodo, MapPinPlus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DARK_ITEM, DARK_MENU, ToolButton } from "../ui";

export default function TaskMenu({ asset, photoTasks, onAttach }) {
  const { tasks, visible, toggle, place, placing } = photoTasks;
  const count = asset.task_links > 0 && <span className="text-xs tabular-nums">{asset.task_links}</span>;
  if (asset.kind !== "photo") return <ToolButton icon={ClipboardPlus} label="Put on a task" onClick={onAttach}>{count}</ToolButton>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><ToolButton icon={ClipboardPlus} label="Tasks" active={Boolean(placing)}>{count}</ToolButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={DARK_MENU}>
        <DropdownMenuItem className={DARK_ITEM} onSelect={() => place()}><MapPinPlus />Pin a task on the photo</DropdownMenuItem>
        <DropdownMenuItem className={DARK_ITEM} onSelect={onAttach}><ListTodo />Put the photo on a task</DropdownMenuItem>
        {tasks.some((task) => task.pin) && <DropdownMenuItem className={DARK_ITEM} onSelect={toggle}>{visible ? <EyeOff /> : <Eye />}{visible ? "Hide pins" : "Show pins"}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}