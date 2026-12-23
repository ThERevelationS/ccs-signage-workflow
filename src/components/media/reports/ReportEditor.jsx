import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorText, mediaCall } from "../mediaClient";
import { ABOVE } from "../ui";
import ReportForm from "./ReportForm";

// Opens a saved report, or starts one for a job. `parts` and `title` are what a
// new one starts with, such as the photos someone had selected.
export default function ReportEditor({ id, jobId, title, parts = [], onClose }) {
  const { data, error } = useQuery({
    queryKey: ["media", "report", id || jobId, parts], queryFn: () => mediaCall("report_open", id ? { report_id: id } : { work_order_id: jobId, sections: parts }),
    gcTime: 0, staleTime: Infinity, retry: false,
  });
  if (data) return <ReportForm start={data} title={title} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={ABOVE}>
        <DialogHeader><DialogTitle>Report</DialogTitle><DialogDescription>{error ? errorText(error) : "Opening"}</DialogDescription></DialogHeader>
        {!error && <Loader2 className="mx-auto h-7 w-7 animate-spin text-muted-foreground" aria-hidden="true" />}
      </DialogContent>
    </Dialog>
  );
}