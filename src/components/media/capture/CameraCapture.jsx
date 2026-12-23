import { Suspense, useEffect, useState } from "react";
import { lazyPage } from "@/lib/lazyPage";
import CameraScreen from "./CameraScreen";
import ShotPrompt from "./ShotPrompt";

const MarkupEditor = lazyPage(() => import("../editor/MarkupEditor"));

// Taking photos, with a stop at the markup editor after each one when that's
// switched on. The camera is released while a photo is being marked up.
export default function CameraCapture({ job, task, purpose, tags, description, onClose }) {
  const [skipped, setSkipped] = useState(0);
  const [taken, setTaken] = useState([]);
  const [last, setLast] = useState("");
  const [editing, setEditing] = useState(null);
  useEffect(() => () => { if (last) URL.revokeObjectURL(last); }, [last]);

  if (editing) return <Suspense fallback={null}><MarkupEditor asset={editing} onClose={() => setEditing(null)} /></Suspense>;
  return (
    <CameraScreen
      job={job}
      task={task}
      prompt={purpose && <ShotPrompt purpose={purpose} taken={taken.length} skipped={skipped} onSkip={() => setSkipped(skipped + 1)} />}
      tags={tags}
      description={description}
      taken={taken}
      last={last}
      onTaken={(id, picture) => {
        setTaken((known) => [...known, id]);
        if (picture) setLast(URL.createObjectURL(picture));
      }}
      onReview={setEditing}
      onClose={onClose}
    />
  );
}