import { boxCorners, handlePoint } from "./markup/geometry";
import { handlesOf, outlineOf } from "./markup/gestures";
import { HANDLE_GAP } from "./useMarkupGestures";

const ACCENT = "#8b5cf6";
const CORNERS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

function Handle({ at: [x, y], turn }) {
  return <circle cx={x} cy={y} r={turn ? 6 : 7} fill={turn ? ACCENT : "#ffffff"} stroke={turn ? "#ffffff" : ACCENT} strokeWidth="2.5" />;
}

function CropFrame({ crop, screen, at }) {
  const [x, y] = at([crop.x, crop.y]);
  const [right, bottom] = at([crop.x + crop.w, crop.y + crop.h]);
  const [w, h] = [right - x, bottom - y];
  const box = { cx: crop.x + crop.w / 2, cy: crop.y + crop.h / 2, w: crop.w, h: crop.h };
  return (
    <>
      <path d={`M0 0H${screen.width}V${screen.height}H0Z M${x} ${y}V${bottom}H${right}V${y}Z`} fill="#000000" fillOpacity="0.6" fillRule="evenodd" />
      <path d={`M${x + w / 3} ${y}v${h} M${x + (w * 2) / 3} ${y}v${h} M${x} ${y + h / 3}h${w} M${x} ${y + (h * 2) / 3}h${w}`} stroke="#ffffff" strokeOpacity="0.4" fill="none" />
      <rect x={x} y={y} width={w} height={h} fill="none" stroke="#ffffff" strokeWidth="1.5" />
      {CORNERS.map((name) => <Handle key={name} at={at(handlePoint(box, name))} />)}
    </>
  );
}

function ScaleLine({ points, at }) {
  const [[ax, ay], [bx, by]] = points.map(at);
  return (
    <>
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#000000" strokeWidth="5" strokeOpacity="0.5" />
      <line x1={ax} y1={ay} x2={bx} y2={by} stroke="#fde047" strokeWidth="2.5" strokeDasharray="7 5" />
      <circle cx={ax} cy={ay} r="5" fill="#fde047" stroke="#000000" />
      <circle cx={bx} cy={by} r="5" fill="#fde047" stroke="#000000" />
    </>
  );
}

// Handles and guides, drawn over the photo at screen size and never saved.
export default function EditorOverlay({ viewport, doc, selected, tool, gesture, scaleLine }) {
  const { view, screen } = viewport;
  if (!view) return null;
  const at = ([x, y]) => [x * view.scale + view.x, y * view.scale + view.y];
  const chosen = doc.objects.filter((object) => selected.includes(object.id));
  const only = chosen.length === 1 ? chosen[0] : null;
  const handles = only ? handlesOf(only, HANDLE_GAP / view.scale).map((handle) => ({ ...handle, at: at(handle.at) })) : [];
  const turn = handles.find((handle) => handle.name === "rotate");
  const scale = (gesture?.kind === "scale" && gesture.points) || scaleLine || doc.calibration?.points;
  const area = gesture?.kind === "marquee" ? gesture.box : null;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
      {chosen.filter((object) => !only || !["line", "arrow", "dimension"].includes(object.type)).map((object) => (
        <polygon key={object.id} points={boxCorners(outlineOf(object)).map((corner) => at(corner).join(",")).join(" ")} fill="none" stroke={ACCENT} strokeWidth="1.5" strokeDasharray="5 4" />
      ))}
      {turn && <line x1={turn.at[0]} y1={turn.at[1]} x2={at(handlePoint(outlineOf(only), "n"))[0]} y2={at(handlePoint(outlineOf(only), "n"))[1]} stroke={ACCENT} strokeWidth="1.5" />}
      {handles.map((handle) => <Handle key={handle.name} at={handle.at} turn={handle.name === "rotate" || handle.name === "label"} />)}
      {tool === "crop" && screen && <CropFrame crop={doc.crop || { x: 0, y: 0, w: doc.width, h: doc.height }} screen={screen} at={at} />}
      {tool === "scale" && scale && <ScaleLine points={scale} at={at} />}
      {area && <rect x={at([area.x, area.y])[0]} y={at([area.x, area.y])[1]} width={area.w * view.scale} height={area.h * view.scale} fill={ACCENT} fillOpacity="0.15" stroke={ACCENT} />}
    </svg>
  );
}