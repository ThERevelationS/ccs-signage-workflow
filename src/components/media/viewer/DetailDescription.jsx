import { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { patchPhotos } from "../mediaCache";
import { errorText, mediaCall } from "../mediaClient";
import { DARK_FIELD } from "../ui";

// Saves when someone clicks away. What they typed stays put if it can't save.
export default function DetailDescription({ asset }) {
  const [text, setText] = useState(asset.description || "");
  const [state, setState] = useState({ note: "", failed: false });

  const save = async () => {
    const description = text.trim();
    if (description === (asset.description || "")) return;
    setState({ note: "Saving", failed: false });
    try {
      const saved = await mediaCall("update", { media_id: asset.id, description });
      patchPhotos([asset.id], () => ({ description: saved.asset.description }));
      setState({ note: "Saved", failed: false });
    } catch (error) {
      setState({ note: `Not saved. ${errorText(error)}`, failed: true });
    }
  };

  return (
    <div>
      <Textarea
        value={text}
        maxLength={4000}
        disabled={asset.status === "deleted"}
        placeholder="Add a description"
        aria-label="Description"
        className={`min-h-20 ${DARK_FIELD}`}
        onChange={(event) => { setText(event.target.value); setState({ note: "", failed: false }); }}
        onBlur={save}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.blur(); }}
      />
      <p role="status" className={`mt-1 min-h-4 text-xs ${state.failed ? "text-red-400" : "text-neutral-400"}`}>
        {state.note}{state.failed && <button type="button" onClick={save} className="ml-1 underline">Try again</button>}
      </p>
    </div>
  );
}