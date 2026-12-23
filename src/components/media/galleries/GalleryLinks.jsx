import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Copy, Loader2 } from "lucide-react";
import { getSessionToken } from "@/components/auth/EmailGate";
import { invokePortal } from "@/components/portal/PortalPanel";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { jobDetail } from "../jobs";

const LINK = "inline-flex min-h-9 items-center gap-1 font-medium text-violet-700 underline-offset-2 hover:underline dark:text-violet-300";

// The customer, job and estimate this gallery belongs to, and the customer's
// own way in. An existing portal link is reused, never replaced.
export default function GalleryLinks({ job, estimateId, shared }) {
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    setBusy(true);
    try {
      const { token } = await invokePortal(getSessionToken(), { action: "create_link", kind: "customer", customer_id: job.customer_id, creation_request_key: crypto.randomUUID() });
      await navigator.clipboard.writeText(`${window.location.origin}/customerportal?token=${encodeURIComponent(token)}`);
      toast({ title: "Portal link copied", description: "It opens this customer's quotes, jobs, invoices and photos. Only send it to them." });
    } catch (error) {
      toast({ variant: "destructive", title: "The link wasn't copied", description: error?.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      <Link className={LINK} to={`/EstimatorCustomers?customer=${encodeURIComponent(job.customer_id)}`} target="_blank">{job.client_name}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
      <Link className={LINK} to={`/JobWorkspace?wo=${encodeURIComponent(job.id)}`} target="_blank">Job {jobDetail(job)}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
      {estimateId && <Link className={LINK} to={`/EstimateDetail?id=${encodeURIComponent(estimateId)}`} target="_blank">Estimate<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>}
      {shared && <Button variant="outline" size="sm" className="ml-auto h-9" disabled={busy} onClick={copy}>{busy ? <Loader2 className="animate-spin" /> : <Copy />}Copy customer&apos;s portal link</Button>}
    </div>
  );
}