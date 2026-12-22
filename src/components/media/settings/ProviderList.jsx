import { useState } from "react";
import { CheckCircle2, CircleAlert, Cloud, HardDrive, Loader2, Server } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import { fileSize } from "../gallery/galleryModel";
import { errorText, mediaCall } from "../mediaClient";
import { Section } from "./SettingsPieces";

const ICONS = { app: HardDrive, google_drive: Cloud, shop_server: Server };

function describe(provider) {
  if (!provider.available) return "Set up for another company.";
  if (provider.key === "app") return "Private storage that comes with the app. Uses the workspace's monthly credits.";
  if (provider.key === "google_drive") {
    if (!provider.connected) return "Not connected.";
    const space = provider.limit_bytes ? `, ${fileSize(provider.used_bytes)} of ${fileSize(provider.limit_bytes)} used` : "";
    return `Connected as ${provider.account}${space}`;
  }
  if (!provider.online) return provider.last_seen_ms ? `Offline. Last seen ${formatDistanceToNow(provider.last_seen_ms, { addSuffix: true })}.` : "Has never connected.";
  return provider.roots.length ? `Online with ${provider.roots.map((root) => root.name).join(", ")}` : "Online, but no shared folders are set up.";
}

// Each test writes a real file, reads it back and removes it.
export default function ProviderList({ providers, onTested }) {
  const [tests, setTests] = useState({});
  const test = async (key) => {
    setTests((known) => ({ ...known, [key]: { busy: true } }));
    try {
      const result = await mediaCall("settings_test", { provider: key });
      onTested(result);
      setTests((known) => ({ ...known, [key]: { ok: true, text: result.folder ? `Working. Files go into ${result.folder}.` : "Working." } }));
    } catch (error) {
      setTests((known) => ({ ...known, [key]: { text: errorText(error) } }));
    }
  };
  return (
    <Section title="Storage locations">
      <ul className="divide-y">
        {providers.map((provider) => {
          const Icon = ICONS[provider.key];
          const result = tests[provider.key];
          return (
            <li key={provider.key} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Icon className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="flex items-center gap-1.5 font-medium">
                  {provider.label}
                  {provider.connected ? <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Connected" /> : <CircleAlert className="h-4 w-4 text-amber-600" aria-label="Not ready" />}
                </p>
                <p className="text-muted-foreground">{describe(provider)}</p>
                {result && !result.busy && <p role="status" className={result.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}>{result.text}</p>}
              </div>
              {provider.available && <Button variant="outline" disabled={result?.busy} onClick={() => test(provider.key)}>{result?.busy && <Loader2 className="animate-spin" />}Test</Button>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}