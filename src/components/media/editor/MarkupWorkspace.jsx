import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { errorCode, errorText, mediaCall } from "../mediaClient";
import AttachDialog from "../tasks/AttachDialog";
import { openTask } from "../tasks/openTask";
import { Confirm, FullScreen } from "../ui";
import { fromMarkup } from "../viewer/pinFrame";
import { useViewport } from "../viewport";
import AdjustMenu from "./AdjustMenu";
import EditorCanvas from "./EditorCanvas";
import EditorHeader from "./EditorHeader";
import EditorOverlay from "./EditorOverlay";
import MarkPanel, { hasPanel } from "./MarkPanel";
import ScalePanel from "./ScalePanel";
import StampMenu from "./StampMenu";
import StyleBar from "./StyleBar";
import ToolPalette from "./ToolPalette";
import VersionMenu from "./VersionMenu";
import { readDraft, useKeptDraft } from "./drafts";
import { keyAction } from "./editorKeys";
import { downloadMarkup, saveMarkup } from "./markupFiles";
import { resetAdjustments, sealDocument } from "./markup/document";
import { optionsFor } from "./tools";
import { useEditorPicture } from "./useEditorPicture";
import { useHistory } from "./useHistory";
import { useMarkupActions } from "./useMarkupActions";
import { useMarkupGestures } from "./useMarkupGestures";

export default function MarkupWorkspace({ asset, source, logo, onClose }) {
  const [unsaved] = useState(() => readDraft(asset.id, source.version));
  const { doc, commit, undo, redo, canUndo, canRedo } = useHistory(source.doc, unsaved);
  const marks = useMarkupActions(doc, commit);
  const { tool, only, selected } = marks;
  const [draft, setDraft] = useState(null);
  const [several, setSeveral] = useState(false);
  const [asking, setAsking] = useState(null);
  const [saving, setSaving] = useState(false);
  const dirty = doc !== source.doc;
  const forgetDraft = useKeptDraft(asset.id, source.version, doc, dirty);
  useEffect(() => { if (unsaved) toast({ title: "Picked up where you left off", description: "This markup hasn't been saved yet." }); }, [unsaved]);

  const box = useMemo(() => (tool !== "crop" && doc.crop) || { x: 0, y: 0, w: doc.width, h: doc.height }, [tool, doc.crop, doc.width, doc.height]);
  const viewport = useViewport(box, { pad: 16, slack: 80, closest: 12 });
  const picture = useEditorPicture(source, doc, viewport.view);
  const pointers = useMarkupGestures({ viewport, doc, tool, style: marks.style, selected, several, onSelect: marks.select, onDraft: setDraft, onFinish: marks.finish });
  const shown = draft?.doc || doc;

  const leave = () => { forgetDraft(); onClose(); };
  const cancel = () => (dirty ? setAsking({ kind: "discard" }) : leave());
  const save = async (base = source.version) => {
    if (saving) return;
    if (!dirty) return leave();
    setSaving(true);
    setAsking(null);
    try {
      await saveMarkup({ ...source, asset, doc, base, logo });
      toast({ title: "Markup saved" });
      leave();
    } catch (error) {
      setSaving(false);
      if (errorCode(error) === "newer_version") setAsking({ kind: "newer", text: errorText(error) });
      else toast({ variant: "destructive", title: "Markup not saved", description: `${errorText(error)} Your work is kept on this device.` });
    }
  };
  const saveOnTop = async () => {
    try {
      const { current } = await mediaCall("annotation_versions", { media_id: asset.id });
      await save(current);
    } catch (error) {
      toast({ variant: "destructive", title: "Markup not saved", description: errorText(error) });
    }
  };
  const download = () => downloadMarkup({ ...source, asset, doc, logo }).catch((error) => toast({ variant: "destructive", title: "The copy couldn't be made", description: errorText(error) }));

  const onKey = (event) => {
    const action = !saving && keyAction(event, { marks, viewport, undo, redo, save: () => save(), doc });
    if (!action) return;
    event.preventDefault();
    action();
  };
  const onEscape = (event) => {
    event.preventDefault();
    if (saving) return;
    if (tool !== "select") marks.pickTool("select");
    else if (selected.length) marks.select([]);
    else cancel();
  };

  let panel = null;
  if (tool === "scale") {
    panel = (
      <ScalePanel
        line={marks.scaleLine} calibration={doc.calibration} unit={marks.style.unit} onClear={() => { commit((current) => ({ ...current, calibration: null })); marks.setScaleLine(null); }}
        onSet={(calibration) => { commit((current) => ({ ...current, calibration })); marks.pickTool("dimension"); }}
      />
    );
  } else if (tool === "crop") {
    panel = (
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" className="h-10 text-neutral-200 hover:bg-neutral-800 hover:text-neutral-50" disabled={!doc.crop} onClick={() => commit((current) => sealDocument({ ...current, crop: null }))}>Undo crop</Button>
        <Button className="h-10 bg-violet-600 text-white hover:bg-violet-700" onClick={() => marks.pickTool("select")}>Done cropping</Button>
      </div>
    );
  } else if (hasPanel(only) && !draft) {
    panel = <MarkPanel key={only.id} object={only} doc={doc} focus={marks.focus.id === only.id ? marks.focus.at : 0} onEdit={marks.edit} onRemove={marks.remove} onDone={() => marks.select([])} onTask={() => (only.task ? openTask(only.task) : setAsking({ kind: "task" }))} />;
  }

  return (
    <FullScreen title={`Mark up a photo from ${asset.client_name}`} onClose={cancel} onEscape={onEscape} onKey={onKey}>
      <EditorHeader
        title={asset.client_name} doc={doc} saving={saving} canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} onFit={viewport.fit}
        onClear={() => commit((current) => ({ ...current, objects: [] }))} onReset={() => commit(resetAdjustments)} onDownload={download} onCancel={cancel} onSave={() => save()}
      >
        {source.version > 0 && <VersionMenu asset={asset} current={source.version} onRestore={(document) => { commit(document); marks.select([]); }} />}
      </EditorHeader>
      <div className={`flex min-h-0 flex-1 flex-col md:flex-row ${saving ? "pointer-events-none opacity-60" : ""}`}>
        <ToolPalette tool={tool} onTool={marks.pickTool}>
          <AdjustMenu doc={doc} onChange={commit} />
          <StampMenu asset={asset} doc={doc} logo={logo} onAdd={marks.add} />
        </ToolPalette>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <StyleBar
            tool={tool} options={optionsFor(tool, marks.chosen)} style={marks.shownStyle} recent={marks.style.recent} onChange={marks.applyStyle} count={selected.length}
            several={several} onSeveral={() => setSeveral(!several)} onDuplicate={marks.duplicate} onRestack={marks.reorder} onDelete={marks.remove}
          />
          <div className="relative min-h-0 flex-1">
            <EditorCanvas viewport={viewport} pointers={pointers} doc={shown} picture={picture} logo={logo} box={box} tool={tool} onDoubleClick={() => { if (only) marks.setFocus({ id: only.id, at: Date.now() }); }}>
              <EditorOverlay viewport={viewport} doc={shown} selected={selected} tool={tool} gesture={draft?.gesture} scaleLine={marks.scaleLine} />
            </EditorCanvas>
            {panel && <div className="absolute left-1/2 top-2 w-[min(600px,calc(100%-16px))] -translate-x-1/2 rounded-xl border border-neutral-700 bg-neutral-900/95 p-2 shadow-xl">{panel}</div>}
          </div>
        </div>
      </div>
      {asking?.kind === "task" && only && (
        <AttachDialog
          ids={[asset.id]} job={{ id: asset.work_order_id, client_name: asset.client_name }} pin={fromMarkup([only.cx, only.cy], doc)} text={only.note} onClose={() => setAsking(null)}
          onAttached={({ work_order_id, task_id }) => marks.edit({ task: { work_order_id, task_id } }, "task")}
        />
      )}
      {asking?.kind === "discard" && <Confirm title="Discard your changes?" text="The markup you added since you opened this photo will be lost." action="Discard" onConfirm={leave} onCancel={() => setAsking(null)} />}
      {asking?.kind === "newer" && <Confirm title="This markup changed" text={`${asking.text} Saving yours makes it the current version. Theirs stays in the list of earlier versions.`} action="Save mine" danger={false} onConfirm={saveOnTop} onCancel={() => setAsking(null)} />}
    </FullScreen>
  );
}