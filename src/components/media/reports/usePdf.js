import { useEffect, useRef, useState } from "react";
import { errorText, mediaCall } from "../mediaClient";

const loadMaker = () => import("./buildReport").catch(() => {
  throw new Error("The PDF maker couldn't be loaded. Reload the page and try again.");
});

// The PDF of what is on screen. It is made when asked for, and kept until
// something in the report changes.
export function usePdf(report, jobId) {
  const key = JSON.stringify(report);
  const [state, setState] = useState({ key: "" });
  const latest = useRef(null);
  useEffect(() => () => latest.current?.stop.abort(), []);

  const make = () => {
    if (latest.current?.key === key) return latest.current.file;
    latest.current?.stop.abort(new Error("The report changed while its PDF was being made. Save it again."));
    const stop = new AbortController();
    const show = (values) => { if (!stop.signal.aborted) setState({ key, ...values }); };
    const work = async () => {
      show({ progress: { done: 0, total: 0 } });
      const [{ buildReport }, parts] = await Promise.all([loadMaker(), mediaCall("report_parts", { work_order_id: jobId, sections: report.sections })]);
      return buildReport({ report, parts, signal: stop.signal, onProgress: (done, total) => show({ progress: { done, total } }) });
    };
    const file = work();
    latest.current = { key, stop, file };
    file.then((made) => show({ file: made }), (error) => {
      show({ error: errorText(error) });
      if (latest.current?.file === file) latest.current = null;
    });
    return file;
  };
  return { ...(state.key === key ? state : {}), key, make };
}