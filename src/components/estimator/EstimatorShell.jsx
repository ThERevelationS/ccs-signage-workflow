import React from "react";
import EstimatorNav from "@/components/estimator/EstimatorNav";
import EstimatorBrandBar from "@/components/estimator/EstimatorBrandBar";
import HelpDrawer from "@/components/estimator/experience/HelpDrawer";
import FirstRunTour from "@/components/estimator/experience/FirstRunTour";

export default function EstimatorShell({ children }) {
  const [helpOpen, setHelpOpen] = React.useState(false);
  return (
    <div className="clay-scope min-h-full flex flex-col bg-gray-50">
      <EstimatorBrandBar onHelp={() => setHelpOpen(true)} />
      <EstimatorNav />
      <div className="flex-1">{children}</div>
      <HelpDrawer open={helpOpen} onOpenChange={setHelpOpen} />
      <FirstRunTour />
    </div>
  );
}
