import { base44 } from "@/api/base44Client";
import { errorStatus } from "../mediaClient";

function putFile(url, blob, onProgress, signal) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    const fail = (message, status) => reject(Object.assign(new Error(message), { status }));
    request.open("PUT", url);
    request.setRequestHeader("Content-Type", blob.type || "application/octet-stream");
    request.upload.onprogress = (event) => { if (event.lengthComputable) onProgress?.(event.loaded / event.total); };
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : fail("Google Drive stopped the upload.", 503));
    request.onerror = () => fail("The connection dropped.", 0);
    request.onabort = () => fail("Cancelled.", 0);
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(blob);
  });
}

// Sends one file where the server said to put it. App storage gives no progress
// while it works, so none is reported for it.
export async function sendPart({ target, blob, name, width, height, onProgress, signal }) {
  const sent = { method: target.method, key: target.key, size: blob.size, width, height };
  if (target.already_sent) return sent;
  if (target.method === "app") {
    const file = new File([blob], name, { type: blob.type || "application/octet-stream" });
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file }).catch((error) => {
      if (errorStatus(error) !== 402) throw error;
      throw Object.assign(new Error("App storage has used up this month's credits."), { status: 402, code: "storage" });
    });
    return { ...sent, key: file_uri };
  }
  await putFile(target.upload_url, blob, onProgress, signal);
  return sent;
}