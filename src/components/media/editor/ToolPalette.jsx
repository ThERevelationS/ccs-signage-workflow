import { useEffect, useRef } from "react";
import { ToolButton } from "../ui";
import { TOOLS } from "./tools";

// Down the left side on a computer, along the bottom on a phone.
export default function ToolPalette({ tool, onTool, children }) {
  const current = useRef(null);
  // Braces matter: newer browsers return a promise here, which React would run as cleanup.
  useEffect(() => { current.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [tool]);
  return (
    <div role="toolbar" aria-label="Markup tools" className="flex shrink-0 gap-1 border-neutral-800 bg-neutral-900 p-1.5 [scrollbar-width:none] max-md:order-last max-md:overflow-x-auto max-md:border-t max-md:pb-[max(6px,env(safe-area-inset-bottom))] md:flex-col md:overflow-y-auto md:border-r">
      {TOOLS.map(({ value, label, key, icon }) => (
        <ToolButton key={value} ref={tool === value ? current : undefined} icon={icon} label={label} hint={key.toUpperCase()} active={tool === value} onClick={() => onTool(value)} />
      ))}
      <span className="shrink-0 bg-neutral-700 max-md:mx-1 max-md:w-px md:my-1 md:h-px" aria-hidden="true" />
      {children}
    </div>
  );
}