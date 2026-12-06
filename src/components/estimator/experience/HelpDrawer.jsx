import React, { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { articleForPath, GLOSSARY } from "./help";
import EstimatorHelpQa from "./ai/EstimatorHelpQa";
import { useWorkspacePreferences } from "@/components/layout/WorkspacePreferencesProvider";

const PARA = /^\*\*(.+)\*\*\s*—?\s*/;

export default function HelpDrawer({ open, onOpenChange }) {
  const { pathname } = useLocation();
  const { patchPrefs } = useWorkspacePreferences();
  const [tab, setTab] = useState("article");
  const article = useMemo(() => articleForPath(pathname), [pathname]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full max-w-[420px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{tab === "article" ? (article?.title || "Help") : tab === "glossary" ? "Glossary" : "Ask Help"}</SheetTitle>
        </SheetHeader>
        <div className="flex gap-1 mt-2 mb-4" role="tablist">
          {[["article", "This page"], ["glossary", "Glossary"], ["ask", "Ask Help"]].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none ${tab === k ? "bg-red-600 text-white" : "bg-gray-100 text-slate-600 hover:bg-gray-200"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "article" ? (
          <div className="text-[13px] leading-6 text-slate-700 space-y-3">
            {article ? (
              article.body.split(/\n\n+/).map((p, i) => {
                const m = p.match(PARA);
                if (m) {
                  return (
                    <p key={i}>
                      <span className="font-semibold text-slate-800">{m[1]}</span>
                      {" — "}{p.slice(m[0].length)}
                    </p>
                  );
                }
                return <p key={i}>{p}</p>;
              })
            ) : (
              <p>No article for this page yet — try the Glossary tab.</p>
            )}
            <button
              type="button"
              className="text-xs text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
              onClick={() => patchPrefs?.({ estimator: { tourDismissed: false } })}
            >
              Restart the Guided tour
            </button>
          </div>
        ) : tab === "ask" ? (open && <EstimatorHelpQa />) : (
          <dl className="text-[13px] leading-6 space-y-3">
            {GLOSSARY.map(([term, def]) => (
              <div key={term}>
                <dt className="font-semibold text-slate-800">{term}</dt>
                <dd className="text-slate-600">{def}</dd>
              </div>
            ))}
          </dl>
        )}
      </SheetContent>
    </Sheet>
  );
}
