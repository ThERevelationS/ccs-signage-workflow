// Keeping a report's PDFs with its job, and getting them back.
import { format } from "date-fns";
import { queryClientInstance as client } from "@/lib/query-client";
import { saveToDevice } from "../imageTools";
import { mediaCall } from "../mediaClient";
import { fingerprint } from "../upload/prepareFile";
import { sendPart } from "../upload/transport";

export const reportsKey = (jobId) => ["media", "reports", jobId || "all"];
export const reportsChanged = () => client.invalidateQueries({ queryKey: ["media", "reports"] });

export function downloadPdf(blob, title, version) {
  const name = (title || "Report").replace(/[\\/:*?"<>|]+/g, " ").trim();
  saveToDevice(blob, `${name}${version ? ` v${version}` : ""}.pdf`);
}

// A PDF has an id of its own, so trying again after a dropped connection goes on
// with the same version instead of saving a second one.
export async function storePdf(reportId, { blob, pages, operation_id }) {
  const checksum = await fingerprint(await blob.arrayBuffer());
  const begun = await mediaCall("report_file_begin", { report_id: reportId, operation_id, size: blob.size, checksum, pages, day: format(new Date(), "yyyy-MM-dd") });
  if (begun.file) return begun.file;
  const part = await sendPart({ target: begun.target, blob, name: `${operation_id}.pdf` });
  return (await mediaCall("report_file_finish", { file_id: begun.file_id, part })).file;
}

export async function fetchPdf(fileId) {
  const { url } = await mediaCall("report_file_open", { file_id: fileId });
  const response = await fetch(url);
  if (!response.ok) throw new Error("This PDF isn't available right now. Try again.");
  return response.blob();
}