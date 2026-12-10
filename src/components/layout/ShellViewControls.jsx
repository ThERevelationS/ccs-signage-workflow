import { motion } from "framer-motion";
import { Minimize2, ChevronsLeft, ChevronsRight, ChevronsDown, ChevronsUp } from "lucide-react";

// Compact / collapse controls for the navigation shell.
export default function ShellViewControls({
  compactView,
  onToggleCompact,
  collapsed,
  onToggleCollapsed,
  navLayout,
} = {}) {
  const CollapseIcon = navLayout === "side"
    ? (collapsed ? ChevronsRight : ChevronsLeft)
    : (collapsed ? ChevronsDown : ChevronsUp);

  return (
    <div
      data-shell-view-controls
      className={`ccs-glass-strip mt-1 flex items-center gap-0.5 rounded-xl ${compactView ? "h-[17px] p-px" : "h-[20px] p-px"}`}
    >
      <motion.button
        type="button"
        data-shell-compact-toggle
        onClick={onToggleCompact}
        aria-pressed={compactView}
        title={compactView ? "Return navigation to comfortable spacing" : "Use compact navigation spacing"}
        className={`flex h-full min-w-0 flex-1 items-center justify-center rounded-lg font-bold tracking-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-500 ${compactView ? "gap-0.5 px-1 text-[10px] whitespace-nowrap" : "gap-1 px-1.5 text-[10px] whitespace-nowrap"} ${compactView
          ? "bg-violet-400/20 text-violet-100 shadow-inner"
          : "text-slate-200 hover:bg-white/10"}`}
        whileHover={{ y: -1, scale: 1.025 }}
        whileTap={{ scale: 0.96 }}
        transition={{ duration: 0.12 }}
      >
        <Minimize2 className="h-3 w-3" />
        <span>{compactView ? "Roomy" : "Compact"}</span>
      </motion.button>
      <motion.button
        type="button"
        data-shell-collapse-toggle
        onClick={onToggleCollapsed}
        aria-pressed={collapsed}
        title={collapsed ? "Pin navigation open" : "Collapse navigation; hover the screen edge to peek"}
        className={`flex h-full min-w-0 flex-1 items-center justify-center rounded-lg font-bold tracking-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet-500 ${compactView ? "gap-0.5 px-1 text-[10px] whitespace-nowrap" : "gap-1 px-1.5 text-[10px] whitespace-nowrap"} ${collapsed
          ? "bg-cyan-400/15 text-cyan-100 shadow-inner"
          : "text-slate-200 hover:bg-white/10"}`}
        whileHover={{ y: -1, scale: 1.025 }}
        whileTap={{ scale: 0.96 }}
        transition={{ duration: 0.12 }}
      >
        <CollapseIcon className="h-3 w-3" />
        <span>{collapsed ? "Pin" : "Collapse"}</span>
      </motion.button>
    </div>
  );
}