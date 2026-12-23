import { Check } from "lucide-react";

// The next shot to take. It moves on with each photo and can be skipped.
export default function ShotPrompt({ purpose, taken, skipped, onSkip }) {
  const place = taken + skipped;
  const shot = purpose.shots[place];
  return (
    <div role="status" className="absolute inset-x-3 top-3 mx-auto flex max-w-lg items-center gap-3 rounded-xl bg-black/70 px-4 py-2.5 text-sm text-white">
      {shot ? (
        <>
          <span className="min-w-0 flex-1"><span className="block text-xs text-neutral-300">{purpose.label}, shot {place + 1} of {purpose.shots.length}</span>{shot}</span>
          <button type="button" onClick={onSkip} className="min-h-10 shrink-0 rounded-md px-2 font-medium underline-offset-2 hover:underline">Skip</button>
        </>
      ) : <span className="flex items-center gap-2"><Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />That&apos;s every suggested shot. Take more if you need them.</span>}
    </div>
  );
}