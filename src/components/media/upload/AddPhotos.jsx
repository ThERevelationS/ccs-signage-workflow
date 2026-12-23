import { useRef, useState } from "react";
import { Camera, FolderOpen, Images, ImageUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import CameraCapture from "../capture/CameraCapture";
import { jobDetail, rememberJob } from "../jobs";
import JobPicker from "../JobPicker";
import { roleOf } from "../tasks/taskModel";
import { ABOVE, SHEET } from "../ui";
import { useMediaSetup } from "../useMediaSetup";
import { PHOTO_TYPES, VIDEO_TYPES } from "./prepareFile";
import { addUploads } from "./uploadManager";
import { useFileDrop } from "./useFileDrop";

// `files` are already chosen when someone dropped or pasted them. With a
// `task`, the photos go on it as well, and onExisting offers the ones the job
// already has.
export default function AddPhotos({ job: given, files = [], task, tags: start = [], note, onExisting, onClose }) {
  const { tags } = useMediaSetup();
  const [job, setJob] = useState(given);
  const [chosen, setChosen] = useState(start);
  const [description, setDescription] = useState("");
  const [camera, setCamera] = useState(false);
  const picker = useRef(null);

  const send = (list) => {
    if (!list.length) return;
    rememberJob(job.id);
    addUploads(list, { job, task, tags: chosen, description: description.trim() });
    onClose();
  };
  const drop = useFileDrop(send, Boolean(job) && !camera);
  const flip = (tag) => setChosen(chosen.includes(tag) ? chosen.filter((known) => known !== tag) : [...chosen, tag]);

  if (camera) return <CameraCapture job={job} task={task} tags={chosen} description={description.trim()} onClose={onClose} />;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className={cn(SHEET, ABOVE)}>
        <DialogHeader className="text-left">
          <DialogTitle>{task ? roleOf(task.role).add : files.length ? `Add ${files.length} ${files.length === 1 ? "file" : "files"}` : "Add photos"}</DialogTitle>
          <DialogDescription>{job ? note || "Tags and the description go on every photo you add now." : "Which job are they for?"}</DialogDescription>
        </DialogHeader>
        {!job ? <JobPicker onPick={setJob} /> : (
          <div {...drop.bind} className={cn("space-y-4 rounded-lg", drop.over && "outline-dashed outline-2 outline-offset-4 outline-violet-500")}>
            <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{job.client_name}</span>
                {jobDetail(job) && <span className="block truncate text-xs text-muted-foreground">{jobDetail(job)}</span>}
              </span>
              {!given && <Button variant="ghost" size="sm" onClick={() => setJob(null)}>Change</Button>}
            </div>
            {tags.length > 0 && (
              <div role="group" aria-label="Tags" className="flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={chosen.includes(tag)}
                    onClick={() => flip(tag)}
                    className={cn("min-h-9 rounded-full border px-3 text-sm transition-colors", chosen.includes(tag) ? "border-violet-600 bg-violet-600 text-white" : "hover:bg-accent")}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}
            <Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} placeholder="Description (optional)" aria-label="Description" />
            {files.length ? (
              <Button className="h-12 w-full bg-violet-600 text-base text-white hover:bg-violet-700" onClick={() => send(files)}><ImageUp />Add {files.length} {files.length === 1 ? "file" : "files"}</Button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button className="h-14 bg-violet-600 text-base text-white hover:bg-violet-700" onClick={() => setCamera(true)}><Camera />Camera</Button>
                <Button className="h-14 text-base" variant="outline" onClick={() => picker.current.click()}><FolderOpen />Choose files</Button>
                {onExisting && <Button className="col-span-2 h-12" variant="outline" onClick={() => onExisting(job)}><Images />Use photos this job already has</Button>}
                <p className="col-span-2 text-center text-xs text-muted-foreground max-md:hidden">You can also drop files here or paste a picture.</p>
              </div>
            )}
            <input ref={picker} type="file" multiple hidden accept={`${PHOTO_TYPES},${VIDEO_TYPES}`} onChange={(event) => send([...event.target.files])} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}