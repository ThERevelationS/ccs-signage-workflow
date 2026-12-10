import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import {
  DEFAULT_KIOSK_OPERATIONS,
  DEFAULT_KIOSK_PAGES,
  KIOSK_KEY_STORAGE,
  clearKioskKey,
  setKioskActive,
} from "@/components/kiosk/kioskClient";

const KioskContext = createContext(null);

export const useKiosk = () => {
  const ctx = useContext(KioskContext);
  if (!ctx) throw new Error("useKiosk must be used inside KioskProvider");
  return ctx;
};

const readKey = () => {
  try { return localStorage.getItem(KIOSK_KEY_STORAGE) || ""; } catch { return ""; }
};
const writeKey = (key) => {
  try { localStorage.setItem(KIOSK_KEY_STORAGE, key); } catch {}
};

const EMPTY = {
  status: "none", // none | active | revoked | unavailable
  device: null,
  policy: null,
  pages: [],
  operations: [],
};

export function KioskProvider({ children }) {
  const [state, setState] = useState({ ...EMPTY, status: readKey() ? "loading" : "none" });
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);

  const apply = useCallback((next) => {
    setKioskActive(next.status === "active");
    setState(next);
  }, []);

  const validate = useCallback(async (keyArg) => {
    const key = String(keyArg ?? readKey()).trim();
    if (!key) { apply({ ...EMPTY }); return { status: "none" }; }
    if (inFlight.current) return { status: state.status };
    inFlight.current = true;
    try {
      const res = await base44.functions.invoke("kioskAction", { action: "validate", kiosk_key: key });
      const data = res?.data || res;
      if (data?.active) {
        apply({
          status: "active",
          device: data.device || null,
          policy: data.policy || null,
          pages: Array.isArray(data.pages) ? data.pages : DEFAULT_KIOSK_PAGES,
          operations: Array.isArray(data.operations) ? data.operations : DEFAULT_KIOSK_OPERATIONS,
        });
        return { status: "active" };
      }
      // The server answered and refused: the key is dead. Stop trusting it so
      // this device can never keep working from a cached policy.
      if (data?.reason === "revoked") {
        // Drop the dead key immediately: a revoked device must not keep this
        // browser pinned to the revoked screen on every future load. A person
        // can still sign in normally on this computer afterwards.
        clearKioskKey();
        apply({ ...EMPTY, status: "revoked", device: data.device || null });
        return { status: "revoked", message: data.message || "" };
      }
      apply({ ...EMPTY });
      return { status: "none", message: data?.message || "" };
    } catch (error) {
      // A transport failure is not a revocation — keep the key and the cached
      // policy so a network blip never signs the shop floor out.
      const status = Number(error?.response?.status ?? error?.status);
      if (status === 401 || status === 403 || status === 409) {
        clearKioskKey();
        apply({ ...EMPTY, status: "revoked" });
        return { status: "revoked", message: "This device's kiosk access was revoked." };
      }
      apply({ ...EMPTY, status: "unavailable" });
      return { status: "unavailable", message: "Kiosk access could not be checked right now." };
    } finally {
      inFlight.current = false;
    }
  }, [apply, state.status]);

  useEffect(() => {
    if (!readKey()) { setKioskActive(false); setState({ ...EMPTY }); return; }
    validate();
    // Re-check periodically so an admin's policy change or revocation reaches
    // a device that is already open, without ever logging it out on its own.
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      validate();
    }, 120000);
    const onFocus = () => validate();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activate = useCallback(async (key) => {
    const trimmed = String(key || "").trim();
    if (!trimmed) return { ok: false, message: "Enter the kiosk access key." };
    writeKey(trimmed);
    const result = await validate(trimmed);
    if (result.status !== "active") {
      clearKioskKey();
      apply({ ...EMPTY });
      return { ok: false, message: result.message || "That access key is not valid." };
    }
    setNotice("");
    return { ok: true };
  }, [apply, validate]);

  const deactivate = useCallback(() => {
    clearKioskKey();
    apply({ ...EMPTY });
  }, [apply]);

  const canPage = useCallback((page) => state.status === "active" && state.pages.includes(page), [state]);
  const canOp = useCallback((op) => state.status === "active" && state.operations.includes(op), [state]);

  return (
    <KioskContext.Provider
      value={{
        ...state,
        notice,
        setNotice,
        activate,
        deactivate,
        refresh: validate,
        canPage,
        canOp,
        isKiosk: state.status === "active",
      }}
    >
      {children}
    </KioskContext.Provider>
  );
}