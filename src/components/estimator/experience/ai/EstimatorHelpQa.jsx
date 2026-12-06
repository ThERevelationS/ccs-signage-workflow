import { useRef, useState } from "react";
import { estimatorAiErrorMessage, invokeEstimatorAiAction } from "../../aiGatewayClient";

export default function EstimatorHelpQa() {
  const active = useRef(false);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [excerpts, setExcerpts] = useState(null);

  async function ask(event) {
    event.preventDefault();
    const text = question.trim();
    if (!text || text.length > 400 || active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    setExcerpts(null);
    try {
      const { result } = await invokeEstimatorAiAction({ action: "estimator_help_qa", input: { question: text } });
      if (!Array.isArray(result?.excerpts)) throw new Error("Invalid help response.");
      setExcerpts(result.excerpts);
    } catch (err) {
      setError(estimatorAiErrorMessage(err, "Could not check the help articles"));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-[13px] leading-5 text-slate-700">
      <p>AI finds relevant excerpts in the estimator help articles. It cannot look up estimates or answer job-specific questions. Do not include customer or job details.</p>
      <form onSubmit={ask} className="space-y-2">
        <label className="block font-semibold">Estimator workflow question
          <textarea value={question} maxLength={400} disabled={busy} rows={3}
            onChange={(event) => {
              setQuestion(event.target.value);
              setExcerpts(null);
              setError("");
            }}
            className="mt-1 block w-full rounded border border-slate-300 p-2 font-normal"
            placeholder="Where do I set quote validity?" />
        </label>
        <button type="submit" disabled={busy || !question.trim()}
          className="rounded border bg-white px-2 py-1 font-semibold disabled:opacity-50">
          {busy ? "Checking articles..." : "Ask Help"}
        </button>
      </form>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      {excerpts && <div aria-live="polite">
        {excerpts.length ? <ul className="space-y-2">{excerpts.map(({ title, text }, index) =>
          <li key={index} className="rounded border border-slate-200 p-2">
            <p className="font-semibold">{title}</p>
            <blockquote>{text.replace(/\*\*/g, "")}</blockquote>
          </li>)}</ul> : <p>The estimator help articles did not provide an answer to this question.</p>}
      </div>}
    </div>
  );
}
