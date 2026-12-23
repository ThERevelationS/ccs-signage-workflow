import { Link } from "react-router-dom";
import { ExternalLink, X } from "lucide-react";
import { format, isValid, parseISO } from "date-fns";
import { clockTime, dayTitle, fileSize } from "../gallery/galleryModel";
import { jobPhotosPath } from "../jobs";
import { ToolButton } from "../ui";
import DetailDescription from "./DetailDescription";
import DetailTags from "./DetailTags";
import DetailTasks from "./DetailTasks";

const FROM = { camera: "", exif: "", file_date: "From the file's date. The photo itself has none.", upload: "Upload time. The photo has no date of its own." };
const STORED = { app: "App storage", google_drive: "Google Drive", shop_server: "Shop server" };
const when = (value) => { const date = parseISO(value || ""); return isValid(date) ? format(date, "MMM d, yyyy 'at' h:mm a") : ""; };

function Row({ label, note, children }) {
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] gap-2">
      <dt className="text-neutral-400">{label}</dt>
      <dd className="min-w-0 break-words">{children}{note && <span className="block text-xs text-neutral-400">{note}</span>}</dd>
    </div>
  );
}

// A side panel on a computer, a sheet from the bottom on a phone.
export default function PhotoDetails({ asset, job, tags, photoTasks, onAttach, onClose }) {
  const located = Number.isFinite(asset.gps_lat) && Number.isFinite(asset.gps_lng);
  const original = asset.parts?.original;
  return (
    <aside aria-label="Photo details" className="select-text overflow-y-auto bg-neutral-900 p-4 text-sm max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:z-10 max-md:max-h-[65%] max-md:rounded-t-2xl max-md:pb-[max(16px,env(safe-area-inset-bottom))] max-md:shadow-2xl md:w-80 md:shrink-0 md:border-l md:border-neutral-800">
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Link to={jobPhotosPath(asset.work_order_id)} className="text-base font-semibold hover:underline">{asset.client_name}</Link>
          {(asset.job_ref || asset.job_title) && <p className="text-neutral-300">{[asset.job_ref, asset.job_title].filter(Boolean).join(" · ")}</p>}
          {job?.address && <p className="text-neutral-400">{job.address}</p>}
        </div>
        <ToolButton icon={X} label="Hide details" onClick={onClose} className="-mr-2 -mt-2" />
      </div>
      <DetailDescription asset={asset} />
      <DetailTags asset={asset} tags={tags} />
      <DetailTasks asset={asset} tasks={photoTasks.tasks} onAttach={onAttach} onPlace={photoTasks.place} />
      <dl className="mt-3 space-y-2.5 border-t border-neutral-800 pt-4">
        <Row label="Taken" note={FROM[asset.captured_source]}>{dayTitle(asset.captured_day)}{clockTime(asset) && ` at ${clockTime(asset)}`}</Row>
        <Row label="Added">{when(asset.uploaded_at)}<span className="block">by {asset.uploaded_by_name}</span></Row>
        {asset.annotation_version > 0 && <Row label="Marked up" note={asset.annotation_version > 1 ? `${asset.annotation_version} saved versions` : ""}>{when(asset.edited_at)}<span className="block">by {asset.edited_by_name}</span></Row>}
        {located && (
          <Row label="Location" note={asset.gps_accuracy_m ? `Within about ${Math.round(asset.gps_accuracy_m)} m` : ""}>
            <a href={`https://www.google.com/maps/search/?api=1&query=${asset.gps_lat},${asset.gps_lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2">
              {asset.gps_lat.toFixed(5)}, {asset.gps_lng.toFixed(5)}<ExternalLink className="h-3.5 w-3.5" aria-label="Opens in Google Maps" />
            </a>
          </Row>
        )}
        <Row label="File" note={[asset.width && `${asset.width} × ${asset.height}`, fileSize(asset.size_bytes), original && STORED[original.provider]].filter(Boolean).join(" · ")}>{asset.file_name}</Row>
        {asset.status === "deleted" && <Row label="Deleted">{when(asset.deleted_at)}<span className="block">by {asset.deleted_by}</span></Row>}
      </dl>
    </aside>
  );
}