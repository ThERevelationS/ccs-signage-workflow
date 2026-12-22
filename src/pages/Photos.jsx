import { useNavigate, useSearchParams } from "react-router-dom";
import Gallery from "@/components/media/gallery/Gallery";

export default function Photos() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const jobId = params.get("wo") || "";
  return (
    <div className="p-2 md:p-3">
      <Gallery key={jobId} jobId={jobId} heading onJob={(job) => navigate(job ? `/Photos?wo=${encodeURIComponent(job.id)}` : "/Photos")} />
    </div>
  );
}