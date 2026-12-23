import { Loader2 } from "lucide-react";

export default function PinHint({ ready, onCancel }) {
  return (
    <div role="status" className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-violet-600 py-0.5 pl-4 pr-1 text-sm font-medium text-white shadow-lg">
      {ready ? "Tap the spot on the photo" : <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Getting ready</>}
      <button type="button" onClick={onCancel} className="min-h-10 rounded-full px-3 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-white">Cancel</button>
    </div>
  );
}