import { useState } from "react";
import { Ellipsis, Play } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/use-toast";
import { errorText } from "../mediaClient";
import MediaThumb from "../MediaThumb";
import { TOP } from "../ui";
import { attachPhotos, detachPhotos } from "./taskActions";
import { ROLES } from "./taskModel";

export default function TaskPhoto({ task, photo, locked, onOpen }) {
  const [busy, setBusy] = useState(false);
  const change = async (work) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast({ variant: "destructive", title: "The photo wasn't changed", description: errorText(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={`relative aspect-square overflow-hidden rounded-lg ${busy ? "opacity-50" : ""}`}>
      <button type="button" onClick={onOpen} aria-label={`Open ${photo.file_name}`} className="h-full w-full outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-violet-500"><MediaThumb asset={photo} /></button>
      {photo.kind === "video" && <Play className="pointer-events-none absolute bottom-1.5 left-1.5 h-4 w-4 fill-white text-white drop-shadow" aria-hidden="true" />}
      {!locked && (
        <DropdownMenu>
          <DropdownMenuTrigger disabled={busy} aria-label={`Change ${photo.file_name}`} className="absolute right-0 top-0 grid h-10 w-10 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-500">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-black/70 text-white"><Ellipsis className="h-4 w-4" aria-hidden="true" /></span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className={TOP}>
            {ROLES.filter((role) => role.value !== photo.role).map((role) => <DropdownMenuItem key={role.value} className="min-h-10" onSelect={() => change(() => attachPhotos(task, [photo.id], { role: role.value }))}>{role.move}</DropdownMenuItem>)}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-10" onSelect={() => change(() => detachPhotos(task, [photo.id]))}>Take it off this task</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}