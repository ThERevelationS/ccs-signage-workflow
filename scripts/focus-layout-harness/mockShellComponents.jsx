import React from "react";

export default function ShellStub({ children }) {
  return children ? <>{children}</> : null;
}

export function MultiPageContainer({ children }) {
  return <>{children}</>;
}

export function useMultiPageView() {
  return {
    additionalPages: [],
    addPage: () => {},
    removePage: () => {},
    clearPages: () => {},
    isInMultiView: false,
  };
}

export function ImportProgressProvider({ children }) {
  return <>{children}</>;
}

export function ResearchProgressProvider({ children }) {
  return <>{children}</>;
}

export function MultiImportProvider({ children }) {
  return <>{children}</>;
}

export function AnnouncementProvider({ children }) {
  return <>{children}</>;
}

// Hook surface consumers import from the aliased modules — added as the
// migration drift audit surfaced each missing export.
export function playSoundEffect() {}
export function useMultiImport() {
  return { imports: [], startImport: () => {}, dismissImport: () => {}, isImporting: false };
}
export function useImportProgress() {
  return { progress: null, isImporting: false, startProgress: () => {}, finishProgress: () => {} };
}
export function useResearchProgress() {
  return { runAction: () => {}, active: false };
}
export function useAnnouncements() {
  return { announcements: [], dismiss: () => {}, loading: false };
}

// Kiosk inactive — layout suites exercise the staff shell, never a kiosk
// device. The real context dual-instantiates under mixed /@fs + alias
// resolution, so it is mocked like the other shell contexts.
export function KioskProvider({ children }) {
  return <>{children}</>;
}
export function useKiosk() {
  return {
    isKiosk: false,
    status: "none",
    device: null,
    policy: null,
    pages: [],
    operations: [],
    notice: "",
    setNotice: () => {},
    activate: async () => ({ ok: false }),
    deactivate: () => {},
    refresh: async () => ({ status: "none" }),
    canPage: () => false,
    canOp: () => false,
  };
}
