import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, FileText, Hammer, Images, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import PortalPhoto from "./PortalPhoto";

async function portalCall(body) {
  const response = await base44.functions.invoke("customerPortalAction", body);
  return response?.data || response;
}

export function usePortalGalleries(token, enabled) {
  const [state, setState] = useState({ galleries: null, failed: false });
  const load = useCallback(() => {
    setState((known) => ({ ...known, failed: false }));
    portalCall({ action: "galleries", token }).then(({ galleries }) => setState({ galleries: galleries || [], failed: false }), () => setState({ galleries: null, failed: true }));
  }, [token]);
  useEffect(() => { if (enabled) load(); }, [enabled, load]);
  return { ...state, reload: load };
}

const PANEL = "rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500";
const TAG = "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50";
const day = (value) => (value ? new Date(`${value}T12:00:00`).toLocaleDateString() : "");

function Related({ gallery, jobs, estimates, onTab }) {
  const job = jobs.find((one) => one.id === gallery.work_order_id);
  const quote = estimates.find((one) => one.id === gallery.estimate_id);
  return (
    <div className="flex flex-wrap gap-2">
      {job && <button type="button" onClick={() => onTab("jobs")} className={TAG}><Hammer className="h-3.5 w-3.5" aria-hidden="true" />Job {job.work_order_number || job.title}</button>}
      {quote && <button type="button" onClick={() => onTab("quotes")} className={TAG}><FileText className="h-3.5 w-3.5" aria-hidden="true" />Quote {quote.estimate_number}</button>}
    </div>
  );
}

function OpenGallery({ token, summary, onBack, ...related }) {
  const [state, setState] = useState({ photos: null, error: "" });
  const [place, setPlace] = useState(-1);
  useEffect(() => {
    let live = true;
    portalCall({ action: "gallery_open", token, gallery_id: summary.id }).then(({ gallery }) => { if (live) setState({ photos: gallery.photos, error: "" }); }, () => { if (live) setState({ photos: [], error: "These photos are no longer available. Contact us if you still need them." }); });
    return () => { live = false; };
  }, [token, summary.id]);
  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <button type="button" onClick={onBack} className="-ml-1 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-slate-600"><ChevronLeft className="h-4 w-4" aria-hidden="true" />All photos</button>
      <div><h2 className="text-lg font-semibold text-slate-900">{summary.title}</h2>{summary.message && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{summary.message}</p>}</div>
      <Related gallery={summary} {...related} />
      {state.error && <p role="alert" className="text-sm text-slate-600">{state.error}</p>}
      {!state.photos && <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-slate-400" aria-label="Loading photos" />}
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(state.photos || []).map((photo, index) => (
          <li key={photo.id}><button type="button" onClick={() => setPlace(index)} aria-label={`Open photo ${index + 1}${photo.day ? ` from ${day(photo.day)}` : ""}`} className="block aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900"><img src={photo.url} alt="" loading="lazy" className="h-full w-full object-cover" /></button></li>
        ))}
      </ul>
      {place >= 0 && <PortalPhoto photos={state.photos} place={place} label={day(state.photos[place].day)} onPlace={setPlace} onClose={() => setPlace(-1)} />}
    </div>
  );
}

// The photos CCS approved for this customer, each tied to its job and quote.
export default function PortalGalleries({ token, state, openId, onOpen, ...related }) {
  const { galleries, failed, reload } = state;
  if (failed) return <div role="alert" className={PANEL}>Your photos couldn&apos;t be loaded. <button type="button" onClick={reload} className="font-semibold underline">Try again</button></div>;
  if (!galleries) return <div className={PANEL}><Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading photos" /></div>;
  const open = galleries.find((gallery) => gallery.id === openId);
  if (open) return <OpenGallery key={open.id} token={token} summary={open} onBack={() => onOpen("")} {...related} />;
  if (!galleries.length) return <div className={PANEL}><Images className="mx-auto mb-2 h-6 w-6" aria-hidden="true" />No photos have been shared with you yet.</div>;
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {galleries.map((gallery) => (
        <li key={gallery.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <button type="button" onClick={() => onOpen(gallery.id)} className="block w-full text-left">
            <span className="block aspect-[16/10] bg-slate-100">{gallery.cover && <img src={gallery.cover} alt="" className="h-full w-full object-cover" />}</span>
            <span className="block px-4 pt-3 font-semibold text-slate-900">{gallery.title}</span>
            <span className="block px-4 text-sm text-slate-500">{gallery.count} {gallery.count === 1 ? "photo" : "photos"}</span>
          </button>
          <div className="px-4 pb-4 pt-2"><Related gallery={gallery} {...related} /></div>
        </li>
      ))}
    </ul>
  );
}