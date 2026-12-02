import React, { useState } from "react";
import { Cpu } from "lucide-react";
import { useEstimatorMode } from "../useEstimatorMode";

export default function AiPanel({ title, description, openRequest = 0, children }) {
  const { isGuided } = useEstimatorMode();
  const [expanded, setExpanded] = useState(null);
  const open = expanded?.request === openRequest ? expanded.open : openRequest > 0 || isGuided;
  return (
    <details open={open} className="rounded-md border border-teal-200 bg-teal-50/40 p-3" data-ai-intake="true">
      <summary onClick={(event) => { event.preventDefault(); setExpanded({ request: openRequest, open: !open }); }}
        className="cursor-pointer rounded-sm text-xs font-semibold text-teal-900 focus-visible:outline focus-visible:outline-2">
        <Cpu aria-hidden="true" className="mr-1.5 inline h-3.5 w-3.5" />{title}
      </summary>
      <p className="mt-1 text-xs text-slate-600">{description}</p>
      {children}
    </details>
  );
}
