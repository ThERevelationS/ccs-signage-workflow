// TEMPORARY test aid, removed once the photo screens are checked.
// Swaps the server for the made-up one, in this browser tab only. Nothing is
// read from or written to the app's own data.
import { base44 } from "@/api/base44Client";
import { answer, db, files, GATEWAYS, user } from "./fakeServer";

const FUNCTIONS = {
  ...GATEWAYS,
  verifySession: async () => ({ valid: true, token: "lab", user }),
  boardFeed: async ({ entity }) => ({ rows: structuredClone(entity === "WorkOrder" ? db.WorkOrder.rows : []), cursor: "", truncated: false }),
  mediaAction: answer,
};

const refuse = (error) => {
  const status = Number(error?.status) || 500;
  if (status === 500) console.error("lab server error", error);
  return Object.assign(new Error(error.message), { response: { status, data: { error: error.message, code: error.code } } });
};

export function install() {
  Element.prototype.setPointerCapture = () => {};
  sessionStorage.setItem("adminUnlocked", "true");
  sessionStorage.setItem("adminSettingsCapability", "lab");
  sessionStorage.setItem("adminSettingsCapabilityExpires", new Date(Date.now() + 3600_000).toISOString());
  base44.functions.invoke = async (name, payload = {}) => {
    const run = FUNCTIONS[name];
    if (!run) throw refuse(Object.assign(new Error(`${name} is not part of this test.`), { status: 404 }));
    return { status: 200, data: await run(payload).catch((error) => { throw refuse(error); }) };
  };
  const Real = window.XMLHttpRequest;
  window.XMLHttpRequest = class extends Real {
    open(method, url, ...rest) {
      this.lab = /UploadPrivateFile/.test(String(url));
      return super.open(this.lab ? "GET" : method, this.lab ? "about:blank" : url, ...rest);
    }

    setRequestHeader(...header) {
      if (!this.lab) super.setRequestHeader(...header);
    }

    send(body) {
      if (!this.lab) {
        super.send(body);
        return;
      }
      const file = body.get("file");
      const key = `private/lab/${file.name}`;
      files.set(key, file);
      super.open("GET", URL.createObjectURL(new Blob([JSON.stringify({ file_uri: key })], { type: "application/json" })), true);
      setTimeout(() => super.send(), 60);
    }
  };
}