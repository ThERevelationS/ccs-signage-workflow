import { useState } from "react";
import Gallery from "./gallery/Gallery";

// Photos beside another page in split view. The address bar belongs to that
// other page, so this pane remembers its own job and filters.
export default function PhotosPane() {
  const [jobId, setJobId] = useState("");
  return <div className="p-2"><Gallery key={jobId} jobId={jobId} heading local onJob={(job) => setJobId(job?.id || "")} /></div>;
}