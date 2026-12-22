import { AlignCenter, AlignLeft, AlignRight, Bold, BringToFront, Copy, Magnet, MousePointerClick, MoveHorizontal, PaintBucket, SendToBack, Trash2 } from "lucide-react";
import { ToolButton } from "../ui";
import { HEAD_SIZES, MARKER_SIZES, TEXT_SIZES, WIDTHS } from "./markup/styles";
import { MEASURE_PRECISIONS, MEASURE_UNITS } from "./markup/measure";
import { BackdropChoice, ColorChoice, Fader, SizeChoice } from "./StyleControls";
import { HINTS } from "./tools";

const DOTS = [4, 7, 11, 16];
const LETTERS = ["text-xs", "text-sm", "text-lg", "text-xl"];
const MARKS = [10, 14, 18, 22];
const HEADS = [10, 14, 19];
const ALIGN = [["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]];
const REDACT = [["solid", "Solid"], ["pixelate", "Pixels"], ["blur", "Blur"]];
const PICKER = "h-9 shrink-0 rounded-lg border-0 bg-neutral-800 px-2 text-xs text-neutral-100 outline-none focus-visible:ring-2 focus-visible:ring-violet-400";

const dot = (size) => <span className="rounded-full bg-neutral-50" style={{ width: size, height: size }} />;

export default function StyleBar({ tool, options, style, recent, onChange, count, several, onSeveral, onDuplicate, onRestack, onDelete }) {
  const has = (option) => options.includes(option);
  const color = has("highlight") ? "highlight" : "color";
  return (
    <div role="toolbar" aria-label="Style" className="flex h-[52px] shrink-0 items-center gap-2 overflow-x-auto border-neutral-800 bg-neutral-900 px-2 [scrollbar-width:none] max-md:order-last max-md:border-t md:border-b">
      {(has("color") || has("highlight")) && <ColorChoice value={style[color]} recent={recent} onChange={(value) => onChange({ [color]: value }, "color")} />}
      {has("width") && <SizeChoice label="Thickness" sizes={WIDTHS} value={style.width} onChange={(width) => onChange({ width })} draw={(index) => dot(DOTS[index])} />}
      {has("marker") && <SizeChoice label="Marker size" sizes={MARKER_SIZES} value={style.marker} onChange={(marker) => onChange({ marker })} draw={(index) => dot(MARKS[index])} />}
      {has("text") && <SizeChoice label="Text size" sizes={TEXT_SIZES} value={style.text} onChange={(text) => onChange({ text })} draw={(index) => <span className={`font-bold ${LETTERS[index]}`}>A</span>} />}
      {has("head") && <SizeChoice label="Arrowhead size" sizes={HEAD_SIZES} value={style.head || 1} onChange={(head) => onChange({ head })} draw={(index) => <span className="border-y-transparent border-l-neutral-50" style={{ borderStyle: "solid", borderWidth: `${HEADS[index] * 0.4}px 0 ${HEADS[index] * 0.4}px ${HEADS[index]}px` }} />} />}
      {has("heads") && <ToolButton icon={MoveHorizontal} label="Arrow on both ends" active={style.heads === 2} onClick={() => onChange({ heads: style.heads === 2 ? 1 : 2 })} />}
      {has("fill") && <ToolButton icon={PaintBucket} label="Fill" active={style.fill} onClick={() => onChange({ fill: !style.fill })} />}
      {has("fill") && style.fill && <Fader label="Fill" value={style.fillOpacity ?? 0.3} onChange={(fillOpacity) => onChange({ fillOpacity }, "fill")} />}
      {has("bold") && <ToolButton icon={Bold} label="Bold" active={style.bold} onClick={() => onChange({ bold: !style.bold })} />}
      {has("align") && ALIGN.map(([align, icon]) => <ToolButton key={align} icon={icon} label={`Align ${align}`} active={style.align === align} onClick={() => onChange({ align })} />)}
      {has("textBg") && <BackdropChoice value={style.textBg || ""} onChange={(textBg) => onChange({ textBg })} />}
      {has("unit") && (
        <>
          <select aria-label="Units" value={style.unit} onChange={(event) => onChange({ unit: event.target.value })} className={PICKER}>
            {MEASURE_UNITS.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
          </select>
          {["ftin", "in"].includes(style.unit) && (
            <select aria-label="Round estimates to" value={style.precision} onChange={(event) => onChange({ precision: Number(event.target.value) })} className={PICKER}>
              {MEASURE_PRECISIONS.map((step) => <option key={step} value={step}>Nearest 1/{step}&quot;</option>)}
            </select>
          )}
        </>
      )}
      {has("redact") && REDACT.map(([mode, label]) => <ToolButton key={mode} label={label} active={style.redact === mode} onClick={() => onChange({ redact: mode })}>{label}</ToolButton>)}
      {has("snap") && <ToolButton icon={Magnet} label="Keep lines level, plumb or at 45°" hint="Shift" active={style.snap} onClick={() => onChange({ snap: !style.snap })} />}
      {has("opacity") && <Fader label="Opacity" value={style.opacity ?? 1} onChange={(opacity) => onChange({ opacity }, "opacity")} />}
      {has("glow") && <Fader label="Strength" value={style.glow ?? 0.5} onChange={(glow) => onChange({ glow }, "opacity")} />}
      {!options.length && <p className="whitespace-nowrap px-2 text-sm text-neutral-400">{count > 1 ? `${count} marks selected` : HINTS[tool]}</p>}
      {(tool === "select" || count > 0) && (
        <div className="ml-auto flex shrink-0 items-center gap-0.5 border-l border-neutral-700 pl-2">
          {tool === "select" && <ToolButton icon={MousePointerClick} label="Select several" hint="Shift" active={several} onClick={onSeveral} />}
          {count > 0 && (
            <>
              <ToolButton icon={Copy} label="Duplicate" hint="Ctrl D" onClick={onDuplicate} />
              <ToolButton icon={BringToFront} label="Bring forward" hint="]" onClick={() => onRestack(1)} />
              <ToolButton icon={SendToBack} label="Send backward" hint="[" onClick={() => onRestack(-1)} />
              <ToolButton icon={Trash2} label="Delete" hint="Del" className="text-red-400" onClick={onDelete} />
            </>
          )}
        </div>
      )}
    </div>
  );
}