import { Stamp } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { clockTime } from "../gallery/galleryModel";
import { sizeOf } from "../imageTools";
import { DARK_ITEM, DARK_MENU, ToolButton } from "../ui";
import { dateStamp, logoStamp } from "./markup/styles";

export default function StampMenu({ asset, doc, logo, onAdd }) {
  const date = parseISO(asset.captured_day || "");
  const day = isValid(date) ? format(date, "MMM d, yyyy") : "";
  const time = clockTime(asset);
  const words = [
    day && ["Date taken", day],
    day && time && ["Date and time taken", `${day}  ${time}`],
    ["Job", [asset.client_name, asset.job_ref].filter(Boolean).join("  ")],
  ].filter(Boolean);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><ToolButton icon={Stamp} label="Add a stamp" /></DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="end" collisionPadding={12} className={DARK_MENU}>
        {words.map(([label, text]) => (
          <DropdownMenuItem key={label} className={DARK_ITEM} onSelect={() => onAdd(dateStamp(doc, text))}>
            <span className="flex-1">{label}</span><span className="ml-4 max-w-48 truncate text-xs text-neutral-400">{text}</span>
          </DropdownMenuItem>
        ))}
        {logo && <DropdownMenuItem className={DARK_ITEM} onSelect={() => onAdd(logoStamp(doc, ...sizeOf(logo)))}>Company logo</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}