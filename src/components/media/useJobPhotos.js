import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/EmailGate";
import { summaryKey } from "./mediaCache";
import { mediaCall } from "./mediaClient";

// How many photos one job has, and its newest few.
export function useJobPhotos(jobId) {
  const { currentUser } = useAuth();
  return useQuery({
    queryKey: summaryKey(jobId),
    queryFn: () => mediaCall("job_summary", { work_order_id: jobId }),
    enabled: Boolean(jobId && currentUser),
  });
}