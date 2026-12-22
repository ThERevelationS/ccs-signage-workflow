// Keeps waiting photos on the device until they are safely stored, so closing
// the tab, losing signal or a flat battery doesn't lose them.
let opening = null;

const open = () => (opening ||= new Promise((resolve) => {
  if (typeof indexedDB === "undefined") return resolve(null);
  const request = indexedDB.open("ccs-photo-uploads", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("uploads", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => resolve(null);
}));

async function run(mode, work) {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = work(db.transaction("uploads", mode).objectStore("uploads"));
    request.onsuccess = () => resolve(request.result ?? true);
    // A full or blocked store only costs the safety net; the upload carries on.
    request.onerror = () => resolve(null);
  });
}

export const saveUpload = (record) => run("readwrite", (store) => store.put(record)).catch(() => null);
export const dropUpload = (id) => run("readwrite", (store) => store.delete(id)).catch(() => null);
export const loadUploads = async () => (await run("readonly", (store) => store.getAll()).catch(() => null)) || [];