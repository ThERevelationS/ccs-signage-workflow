import { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fbCall, waitForCommand } from "@/components/files/fileBridgeClient";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";
import { getModule } from "../../moduleRegistry";
import { prepareFoundationDraft } from "./adapters/foundation";
import { prepareChannelLettersDraft } from "./adapters/channelLetters";
import { prepareVinylDraft } from "./adapters/vinyl";
import { prepareMaintenanceDraft } from "./adapters/maintenance";
import { preparePaintingDraft } from "./adapters/painting";
import { prepareCncDraft } from "./adapters/cnc";
import { prepareLaserDraft } from "./adapters/laser";
import { prepareMetalDraft } from "./adapters/metal";
import { prepareBrickStoneDraft } from "./adapters/brickStone";
import { prepareCustomItemsDraft } from "./adapters/customItems";
import { preparePermittingDraft } from "./adapters/permitting";
import { JobDraftFields } from "./JobDraftReview";
import {
  JOB_PHOTO_TYPES, MAX_JOB_ANSWER_LENGTH, MAX_JOB_ANSWERS, MAX_JOB_PHOTOS,
  blockingJobQuestions, jobPhotoSizeAllowed, readJobBrief, recordJobAnswers, remainingJobQuestions,
} from "./jobIntakeModel";

const answerRounds = 3;
const serverPhoto = (row) => /^(jpe?g|png|webp)$/i.test(row.ext || "") && jobPhotoSizeAllowed(row.size);
const unwrap = (response) => response?.data ?? response;

async function resolveJobPhoto(photo) {
  let url;
  if (photo.file) {
    const result = await base44.integrations.Core.UploadFile({ file: photo.file });
    url = result?.file_url;
  } else {
    const { root_key, path, sha256, size } = photo;
    const queued = unwrap(await fbCall("queue_fetch", { root_key, path, sha256, size }));
    if (!queued?.command_id) throw new Error(`Could not request ${photo.name} from FileBridge.`);
    const command = await waitForCommand(queued.command_id, { timeoutMs: 60000 });
    if (command?.result?.secure_download) throw new Error(`${photo.name} is restricted and cannot be sent to AI.`);
    if (command?.status !== "completed" || !jobPhotoSizeAllowed(command.result?.bytes)) {
      throw new Error(`FileBridge did not deliver a supported photo for ${photo.name}.`);
    }
    url = command.result.file_url;
  }
  if (typeof url !== "string" || !/^https:\/\/\S+$/i.test(url)) {
    throw new Error(`No usable photo URL was returned for ${photo.name}.`);
  }
  return url;
}

const adapters = { foundation: prepareFoundationDraft, channel_letters: prepareChannelLettersDraft, vinyl: prepareVinylDraft, maintenance: prepareMaintenanceDraft, painting: preparePaintingDraft, cnc: prepareCncDraft, laser: prepareLaserDraft, metal: prepareMetalDraft, brick_stone: prepareBrickStoneDraft, custom_items: prepareCustomItemsDraft };
const photoKey = (row, root) => JSON.stringify([root, row.path]);

function Notes({ title, items }) {
  if (!items?.length) return null;
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-slate-700">
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
}

export default function JobIntakeDialog({ open, onOpenChange, estimateId, customerId, onApprove }) {
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState([]);
  const [serverFiles, setServerFiles] = useState(null);
  const [brief, setBrief] = useState(null);
  const [plan, setPlan] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [entries, setEntries] = useState({});
  const [round, setRound] = useState(0);
  const [decisions, setDecisions] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const urls = useRef(new Map());
  const baseQuestions = (plan ? plan.questions_remaining : brief?.questions) || [];
  const blocking = plan ? blockingJobQuestions(plan.products, adapters) : [];
  const questions = remainingJobQuestions([...blocking, ...baseQuestions], answers);
  const editableQuestions = questions.slice(0, MAX_JOB_ANSWERS - answers.length);
  const canRespond = round < answerRounds && !Object.values(decisions).some((status) => status === "added" || status === "check");

  const run = async (label, work) => {
    if (!open || inFlight.current) return;
    inFlight.current = true;
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(estimatorAiErrorMessage(err, "Could not continue"));
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  };

  const addUploads = (event) => {
    const files = [...event.target.files];
    const additions = files.filter((file) => JOB_PHOTO_TYPES.includes(file.type) && jobPhotoSizeAllowed(file.size))
      .map((file) => ({ id: JSON.stringify([file.name, file.size, file.lastModified]), name: file.name, file }));
    const next = [...new Map([...photos, ...additions].map((photo) => [photo.id, photo])).values()];
    setPhotos(next.slice(0, MAX_JOB_PHOTOS));
    setError(files.length !== additions.length || next.length > MAX_JOB_PHOTOS
      ? "Only JPEG, PNG and WebP photos up to 10 MB each are accepted, with a maximum of 10 photos." : "");
    event.target.value = "";
  };

  const analyze = () => run("Reading job brief...", async () => {
    const file_urls = [];
    for (const photo of photos) {
      const url = urls.current.get(photo.id) ?? await resolveJobPhoto(photo);
      if (photo.file) urls.current.set(photo.id, url);
      file_urls.push(url);
    }
    const { result } = await invokeEstimatorAiAction({
      action: "job_brief", estimate_id: estimateId, input: { text: text.trim() }, file_urls,
    });
    setBrief(readJobBrief(result?.brief));
  });

  const buildPlan = () => run("Drafting products...", async () => {
    const next = recordJobAnswers(answers, editableQuestions, entries);
    if (plan && next.length === answers.length) return;
    const { result } = await invokeEstimatorAiAction({
      action: "job_plan", estimate_id: estimateId, input: { brief, answers: next },
    });
    if (!Array.isArray(result?.products)) throw new Error("The gateway did not return a product plan.");
    setPlan(result);
    setAnswers(next);
    setEntries({});
    setDecisions({});
    setRound((value) => value + 1);
  });

  const startOver = () => {
    urls.current.clear();
    setText("");
    setPhotos([]);
    setServerFiles(null);
    setBrief(null);
    setPlan(null);
    setAnswers([]);
    setEntries({});
    setRound(0);
    setDecisions({});
    setError("");
  };

  return (
    <Dialog open={open} onOpenChange={(value) => { if (!inFlight.current) onOpenChange(value); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto" hideClose={!!busy}>
        <DialogTitle>Describe the job</DialogTitle>
        <DialogDescription>
          Turn a description and optional site photos into a draft product plan. AI cannot set prices or approve a design.
        </DialogDescription>
        {!brief && (
          <div className="space-y-3 text-sm">
            <label className="block font-semibold">Job description
              <textarea className="mt-1 block w-full rounded border p-2 font-normal" rows={4}
                placeholder="Describe what the customer wants, known dimensions and site conditions."
                value={text} maxLength={20000} disabled={!!busy} onChange={(event) => setText(event.target.value)} />
            </label>
            <label className="block">Upload photos (JPEG, PNG or WebP; 10 MB each)
              <input className="block max-w-full text-xs" type="file" accept={JOB_PHOTO_TYPES.join(",")} multiple
                disabled={!!busy || photos.length >= MAX_JOB_PHOTOS} onChange={addUploads} />
            </label>
            <Button type="button" size="sm" variant="outline" disabled={!!busy || !customerId}
              onClick={() => run("Loading linked server photos...", async () => {
                const data = unwrap(await fbCall("get_customer_files", { customer_id: customerId, limit: 100 }));
                if (!data?.ok) throw new Error(data?.error || "FileBridge is unavailable.");
                setServerFiles((data.links || []).flatMap(({ link, files }) =>
                  (files || []).filter((file) => link?.root_key && serverPhoto(file)).map((file) => ({
                    id: photoKey(file, link.root_key), root_key: link.root_key, path: file.path,
                    folder: link.folder_path, name: file.name, sha256: file.sha256, size: file.size,
                  }))));
              })}>Browse FileBridge photos</Button>
            {!customerId && <p className="text-xs text-slate-600">Link a customer to browse their server photos.</p>}
            {serverFiles && (
              <div className="max-h-36 space-y-1 overflow-auto rounded border p-2">
                {!serverFiles.length && <p>No eligible photos found in the linked folders.</p>}
                {serverFiles.map((file) => (
                  <button type="button" key={file.id} title={file.folder} className="block w-full truncate text-left text-teal-800 underline disabled:text-slate-500"
                    disabled={!!busy || photos.length >= MAX_JOB_PHOTOS || photos.some(({ id }) => id === file.id)}
                    onClick={() => setPhotos((current) => current.length < MAX_JOB_PHOTOS && !current.some(({ id }) => id === file.id) ? [...current, file] : current)}>
                    {file.name} <span className="text-slate-600">({file.folder})</span>
                  </button>
                ))}
              </div>
            )}
            {!!photos.length && (
              <ul className="space-y-1">
                {photos.map(({ id, name }) => <li className="flex items-center justify-between gap-2" key={id}>
                  <span className="break-all">{name}</span>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${name}`} disabled={!!busy}
                    onClick={() => { urls.current.delete(id); setPhotos(photos.filter((p) => p.id !== id)); }}>Remove</Button>
                </li>)}
              </ul>
            )}
            <p className="text-xs text-slate-600">Analyze sends the selected photos to AI. Restricted FileBridge photos are not sent.</p>
            <Button type="button" size="sm" onClick={analyze} disabled={!!busy || (!text.trim() && !photos.length)}>Analyze job</Button>
          </div>
        )}
        {brief && (
          <div className="space-y-3 text-sm">
            <details open={!plan} className="space-y-2 rounded border p-3">
              <summary className="cursor-pointer font-semibold">Job brief</summary>
              <Notes title="Observations" items={brief.observations} />
              <Notes title="Stated requirements" items={brief.facts} />
              <Notes title="Unknowns" items={brief.unknowns} />
            </details>
            {canRespond && editableQuestions.length > 0 && (
              <fieldset disabled={!!busy} className="space-y-2">
                <legend className="font-semibold">{plan ? "Remaining questions" : "Follow-up questions"} (optional)</legend>
                <p className="text-xs text-slate-600">Leave unanswered details blank. Do not guess.</p>
                {editableQuestions.map((question, i) => (
                  <label className="block" key={question}>{question}
                    <textarea className="mt-1 block w-full rounded border p-2" rows={1} maxLength={MAX_JOB_ANSWER_LENGTH}
                      value={entries[i] || ""} onChange={(e) => setEntries({ ...entries, [i]: e.target.value })} />
                  </label>
                ))}
              </fieldset>
            )}
            {!plan && <Button type="button" size="sm" disabled={!!busy} onClick={buildPlan}>Draft product plan</Button>}
            {plan && (
              <div className="space-y-2">
                {canRespond && editableQuestions.length > 0 ? (
                  <Button type="button" size="sm" variant="outline" disabled={!!busy || !Object.values(entries).some((x) => x.trim())}
                    onClick={buildPlan}>Revise plan with answers</Button>
                ) : <Notes title="Still unknown" items={questions} />}
                <Notes title="Rejected products"
                  items={(plan.rejected_products || []).map((row) => `${row.module_key || "Unnamed"}: ${row.reason === "invalid_draft_json" ? "malformed draft — try again" : "unknown module"}`)} />
                <h4 className="font-semibold">Proposed products</h4>
                {!plan.products.length && <p>No products were proposed. You can still add products manually.</p>}
                {plan.products.map((row, i) => {
                  if (row.module_key === "permitting") {
                    const { preview, issues } = preparePermittingDraft(row.draft);
                    return (
                      <article key={i} className="space-y-2 rounded border border-slate-200 p-3">
                        <h5 className="font-semibold">Permitting office suggestions</h5>
                        <p className="text-xs text-slate-700">
                          Unverified leads only. Confirm offices in the permitting catalog. This does not determine permit requirements,
                          set fees, or add a product.
                        </p>
                        {!!preview.length && <JobDraftFields rows={preview} />}
                        <Notes title="Details to verify" items={issues} />
                      </article>
                    );
                  }
                  const module = getModule(row.module_key);
                  const prepared = module && Object.hasOwn(adapters, module.key) ? adapters[module.key](row.draft) : null;
                  const decision = decisions[i];
                  return (
                    <article key={i} className="space-y-2 rounded border border-slate-200 p-3">
                      <h5 className="font-semibold">{row.label || module?.label || "Unknown product"}</h5>
                      {module && <p className="text-xs text-slate-600">{module.label}</p>}
                      <Notes title="Assumptions to verify" items={row.assumptions} />
                      {prepared?.edit && <JobDraftFields rows={prepared.preview} />}
                      <Notes title="Details to verify" items={prepared?.warnings} />
                      {prepared ? <Notes title="Needs review before adding" items={prepared.issues} />
                        : <p className="text-slate-600">No intake adapter is available yet. Add this product manually if needed.</p>}
                      {decision === "added" && <p role="status">Product added. Review and save the draft in its builder.</p>}
                      {decision === "check" && <p role="alert">Check the Products list and use Resume Product Add if shown. This proposal will not try to create a duplicate.</p>}
                      {decision === "skipped" && <Button type="button" size="sm" variant="ghost" disabled={!!busy}
                        onClick={() => setDecisions({ ...decisions, [i]: undefined })}>Undo skip</Button>}
                      {!decision && (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" disabled={!!busy || !prepared?.edit} onClick={() =>
                            run("Adding approved product...", async () => {
                              try {
                                await onApprove(module, prepared);
                                setDecisions({ ...decisions, [i]: "added" });
                              } catch (err) {
                                setDecisions({ ...decisions, [i]: "check" });
                                throw err;
                              }
                            })}>Approve and open builder</Button>
                          <Button type="button" size="sm" variant="outline" disabled={!!busy}
                            onClick={() => setDecisions({ ...decisions, [i]: "skipped" })}>Skip</Button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
            <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={startOver}>Start a new intake</Button>
          </div>
        )}
        {busy && <p role="status" aria-live="polite" className="text-sm text-teal-800">{busy}</p>}
        {error && <p role="alert" className="whitespace-pre-line text-sm text-red-700">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
