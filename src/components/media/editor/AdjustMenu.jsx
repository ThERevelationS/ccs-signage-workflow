import { FlipHorizontal2, FlipVertical2, RotateCw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DARK_MENU, ToolButton } from "../ui";
import { flipDocument, flipDocumentUpDown, resetAdjustments, sealDocument, turnDocument } from "./markup/document";
import { TuneSlider } from "./StyleControls";

const TUNES = [["brightness", "Brightness"], ["contrast", "Contrast"], ["saturation", "Color"]];

export default function AdjustMenu({ doc, onChange }) {
  return (
    <Popover>
      <PopoverTrigger asChild><ToolButton icon={SlidersHorizontal} label="Adjust photo" /></PopoverTrigger>
      <PopoverContent side="right" align="end" collisionPadding={12} className={`w-72 space-y-4 p-3 ${DARK_MENU}`}>
        <div className="flex justify-between">
          <ToolButton icon={RotateCw} label="Turn right" onClick={() => onChange(turnDocument)}>Turn</ToolButton>
          <ToolButton icon={FlipHorizontal2} label="Flip left to right" onClick={() => onChange(flipDocument)} />
          <ToolButton icon={FlipVertical2} label="Flip upside down" onClick={() => onChange(flipDocumentUpDown)} />
        </div>
        {TUNES.map(([key, label]) => (
          <TuneSlider key={key} label={label} value={doc.adjust[key]} onChange={(value) => onChange((current) => sealDocument({ ...current, adjust: { ...current.adjust, [key]: value } }), `adjust:${key}`)} />
        ))}
        <Button variant="secondary" className="w-full" disabled={!doc.adjusted} onClick={() => onChange(resetAdjustments)}>Reset photo</Button>
      </PopoverContent>
    </Popover>
  );
}