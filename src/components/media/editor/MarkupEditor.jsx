import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadImage } from "../imageTools";
import { errorText } from "../mediaClient";
import { FullScreen } from "../ui";
import { useMediaSetup } from "../useMediaSetup";
import MarkupWorkspace from "./MarkupWorkspace";
import { openMarkup } from "./markupFiles";

export default function MarkupEditor({ asset, onClose }) {
  const { company } = useMediaSetup();
  const [state, setState] = useState({ source: null, error: "" });
  const [logo, setLogo] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // Opens once per photo. A gallery refresh behind the editor must not reload it.
  useEffect(() => {
    let live = true;
    setState({ source: null, error: "" });
    openMarkup(asset).then(
      (source) => { if (live) setState({ source, error: "" }); },
      (error) => { if (live) setState({ source: null, error: errorText(error) }); },
    );
    return () => { live = false; };
  }, [asset.id, attempt]);

  useEffect(() => {
    if (company.logo_url) loadImage(company.logo_url).then(setLogo, () => {});
  }, [company.logo_url]);

  if (state.source) return <MarkupWorkspace asset={asset} source={state.source} logo={logo} onClose={onClose} />;
  return (
    <FullScreen title="Opening markup" onClose={onClose}>
      <div className="m-auto flex max-w-sm flex-col items-center gap-4 p-6 text-center" role="status">
        {state.error ? (
          <>
            <p className="text-sm">{state.error}</p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setAttempt(attempt + 1)}>Try again</Button>
              <Button variant="ghost" className="text-neutral-200 hover:bg-neutral-800 hover:text-neutral-50" onClick={onClose}>Close</Button>
            </div>
          </>
        ) : <Loader2 className="h-8 w-8 animate-spin" aria-label="Opening the photo" />}
      </div>
    </FullScreen>
  );
}