import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/use-toast";
import { queryClientInstance as client } from "@/lib/query-client";
import { errorText, mediaCall } from "../mediaClient";
import CopyList from "./CopyList";
import NamingRules from "./NamingRules";
import ProviderList from "./ProviderList";
import RouteCheck from "./RouteCheck";
import RoutingRules from "./RoutingRules";
import { Section } from "./SettingsPieces";
import TagLibrary from "./TagLibrary";
import { draftOf } from "./storageRules";

function SettingsForm({ data }) {
  const [saved, setSaved] = useState(data.settings);
  const [draft, setDraft] = useState(() => draftOf(data.settings));
  const [state, setState] = useState({ busy: false, error: "" });
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(saved));
  const change = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const roots = data.providers.find((provider) => provider.key === "shop_server")?.roots || [];

  // Tags and tests save on their own. Their new revision only counts as ours
  // when nobody else saved in between.
  const stepOn = ({ revision, ...values }) => setSaved((known) => ({ ...known, ...values, revision: revision === known.revision + 1 ? revision : known.revision }));

  const save = async () => {
    setState({ busy: true, error: "" });
    try {
      const { location, ...storage } = draft;
      const { settings } = await mediaCall("settings_save", { revision: saved.revision, storage, capture: { location } });
      setSaved(settings);
      setDraft(draftOf(settings));
      client.invalidateQueries({ queryKey: ["media", "setup"] });
      toast({ title: "Photo storage saved" });
      setState({ busy: false, error: "" });
    } catch (error) {
      setState({ busy: false, error: errorText(error) });
    }
  };

  return (
    <div className="space-y-4 pb-20">
      <ProviderList providers={data.providers} onTested={({ revision }) => stepOn({ revision })} />
      <RoutingRules rules={draft.rules} providers={data.providers} roots={roots} rootKey={draft.server_root_key} onRules={(rules) => change({ rules })} onRoot={(server_root_key) => change({ server_root_key })} />
      <NamingRules draft={draft} folderTokens={data.folder_tokens} fileTokens={data.file_tokens} onChange={change} />
      <RouteCheck draft={draft} />
      <Section title="Taking photos">
        <label className="flex min-h-10 cursor-pointer items-center justify-between gap-4 text-sm">
          <span><span className="block font-medium">Record where photos are taken</span><span className="text-muted-foreground">Only while the in-app camera is open, and only if the person allows it on their device.</span></span>
          <Switch checked={draft.location} onCheckedChange={(location) => change({ location })} />
        </label>
      </Section>
      <CopyList />
      <TagLibrary tags={saved.tags} onSaved={({ tags, revision }) => { stepOn({ tags, revision }); client.invalidateQueries({ queryKey: ["media", "setup"] }); }} />
      {(dirty || state.error) && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-background p-3 shadow-lg">
          <p role={state.error ? "alert" : undefined} className={`mr-auto text-sm ${state.error ? "text-red-700 dark:text-red-400" : "text-muted-foreground"}`}>{state.error || "You have unsaved changes."}</p>
          <Button variant="outline" disabled={state.busy} onClick={() => { setDraft(draftOf(saved)); setState({ busy: false, error: "" }); }}>Undo changes</Button>
          <Button className="bg-violet-600 text-white hover:bg-violet-700" disabled={state.busy || !dirty} onClick={save}>{state.busy && <Loader2 className="animate-spin" />}Save</Button>
        </div>
      )}
    </div>
  );
}

export default function PhotoSettings() {
  const { data, error, refetch, isFetching } = useQuery({ queryKey: ["media", "settings"], queryFn: () => mediaCall("settings_get"), gcTime: 0, staleTime: Infinity });
  if (data) return <SettingsForm data={data} />;
  if (error && !isFetching) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border p-4 text-sm">
        <p>{errorText(error)}</p>
        <Button variant="outline" onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }
  return <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Loading photo storage</p>;
}