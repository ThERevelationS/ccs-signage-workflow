import React, { useState } from "react";
import CustomerFilesPanel from "@/components/files/CustomerFilesPanel";
import { FolderOpen, ChevronDown, ChevronRight } from "lucide-react";

// X4-03: the customer server-files drawer inside EstimateDetail. Mounts the
// FileBridge panel lazily on first expand so estimates without folders never
// pay the lookup cost. Renders nothing without a linked customer.
export default function EstimateFilesPanel({ customerId, customerName }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (!customerId) return null;
  return (
    <div className="clay-card p-3 mb-4 text-sm">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setMounted(true);
        }}
        className="w-full flex items-center gap-2 font-semibold text-left"
      >
        {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        <FolderOpen className="w-4 h-4 text-amber-600" />
        Server files
      </button>
      {open && mounted && (
        <div className="mt-2">
          <CustomerFilesPanel customerId={customerId} customerName={customerName} />
        </div>
      )}
    </div>
  );
}
