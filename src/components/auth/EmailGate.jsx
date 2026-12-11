import { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2 } from "lucide-react";

const TOKEN_KEY = "sss_session_token";
const ADMIN_UNLOCKED_KEY = "adminUnlocked";
const ADMIN_CAPABILITY_KEY = "adminSettingsCapability";
const ADMIN_CAPABILITY_EXPIRES_KEY = "adminSettingsCapabilityExpires";

export function getSessionToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}

// Mirrors the verified session user outside React so non-hook call sites
// (entity loaders, role checks inside load callbacks) can resolve the same
// AuthorizedEmail identity without a network round-trip.
let lastSessionUser = null;
export function getSessionUser() {
  return lastSessionUser;
}

// A staff-facing read can be rejected as unauthenticated while this tab still
// holds a signed-in identity: the token was cleared in another tab, browser
// storage was evicted, or a password reset revoked the session. Loaders only
// see a raw 401, so rejections are reported here and resolved once by the
// session layer — reverifying the stored token, and only dropping a session
// that is genuinely gone (which reopens sign-in). Failures here never replace
// the original request error.
let sessionRejectionListener = null;
export function notifySessionRejected() {
  try {
    sessionRejectionListener?.();
  } catch {
    // Recovery is best-effort; the caller keeps its own error handling.
  }
}

export function clearAdminSettingsAuthorization() {
  try {
    sessionStorage.removeItem(ADMIN_UNLOCKED_KEY);
    sessionStorage.removeItem(ADMIN_CAPABILITY_KEY);
    sessionStorage.removeItem(ADMIN_CAPABILITY_EXPIRES_KEY);
  } catch {}
}

export function getStoredAdminSettingsCapability() {
  try {
    const capability = String(sessionStorage.getItem(ADMIN_CAPABILITY_KEY) || "").trim();
    const expiresAt = Date.parse(String(sessionStorage.getItem(ADMIN_CAPABILITY_EXPIRES_KEY) || ""));
    if (capability && Number.isFinite(expiresAt) && expiresAt > Date.now()) return capability;
  } catch {}
  clearAdminSettingsAuthorization();
  return "";
}

// Read-only: the stored capability's expiry timestamp (ms) so callers can
// schedule a re-lock exactly at expiry. Returns null when nothing usable is
// stored; unlike getStoredAdminSettingsCapability it never mutates storage.
export function getStoredAdminSettingsCapabilityExpiry() {
  try {
    const capability = String(sessionStorage.getItem(ADMIN_CAPABILITY_KEY) || "").trim();
    const expiresAt = Date.parse(String(sessionStorage.getItem(ADMIN_CAPABILITY_EXPIRES_KEY) || ""));
    if (capability && Number.isFinite(expiresAt)) return expiresAt;
  } catch {}
  return null;
}

export function hasStoredAdminSettingsAuthorization() {
  try {
    return sessionStorage.getItem(ADMIN_UNLOCKED_KEY) === "true" && !!getStoredAdminSettingsCapability();
  } catch {
    return false;
  }
}

export function storeAdminSettingsAuthorization(capability, expiresAt) {
  sessionStorage.setItem(ADMIN_UNLOCKED_KEY, "true");
  sessionStorage.setItem(ADMIN_CAPABILITY_KEY, capability);
  sessionStorage.setItem(ADMIN_CAPABILITY_EXPIRES_KEY, expiresAt);
}

const AuthContext = createContext(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
};

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUserState] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [staffLinkError, setStaffLinkError] = useState("");
  // True once the platform sign-in is known to have no staff invitation
  // (not linked, deactivated, or expired). The app is invite-only: this state
  // closes the app instead of offering guest browsing.
  const [inviteBlocked, setInviteBlocked] = useState(false);

  const setCurrentUser = useCallback((user) => {
    lastSessionUser = user || null;
    setCurrentUserState(user || null);
  }, []);

  // The app signs in through the platform login. With no stored staff session,
  // the verified platform identity is exchanged for one on the server — the
  // old separate username/password prompt is never shown.
  const bootstrapStaffSession = useCallback(async () => {
    try {
      const res = await base44.functions.invoke("verifySession", { action: "bootstrap" });
      const data = res?.data || res;
      if (data?.valid && data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        setCurrentUser(data.user);
        setStaffLinkError("");
        setInviteBlocked(false);
        return true;
      }
      if (data?.not_linked === true) setInviteBlocked(true);
      setStaffLinkError(data?.error || "");
      return false;
    } catch (error) {
      // 403 means the platform identity resolved but has no usable staff
      // invitation (not linked / deactivated / expired) — never a guest.
      if (Number(error?.response?.status ?? error?.status) === 403) setInviteBlocked(true);
      setStaffLinkError(error?.response?.data?.error || "Your sign-in is not linked to a staff account yet.");
      return false;
    }
  }, [setCurrentUser]);

  // Restore session from stored token, otherwise adopt the platform sign-in.
  const restoreSession = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      clearAdminSettingsAuthorization();
      await bootstrapStaffSession();
      setIsLoading(false);
      return;
    }
    const dropAndBootstrap = async () => {
      localStorage.removeItem(TOKEN_KEY);
      clearAdminSettingsAuthorization();
      setCurrentUser(null);
      await bootstrapStaffSession();
    };
    try {
      const res = await base44.functions.invoke("verifySession", { token });
      const data = res?.data || res;
      if (data?.valid && data.user) {
        setCurrentUser(data.user);
        setStaffLinkError("");
      } else if (data?.valid === false) {
        await dropAndBootstrap();
      }
    } catch (error) {
      // A temporary service failure is not session revocation. Keep the token
      // for the next verification, but do not grant access without verification.
      if ([401, 409].includes(Number(error?.response?.status ?? error?.status))) {
        await dropAndBootstrap();
      }
    }
    setIsLoading(false);
  }, [setCurrentUser, bootstrapStaffSession]);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  // Resolve a rejected read once per wave of 401s. The token is reverified
  // rather than trusted or blindly discarded: only a session that is actually
  // gone ends here — a transient service failure keeps it so the next load can
  // recover without a pointless re-sign-in.
  const sessionRecheckInFlight = useRef(false);
  const resolveSessionRejection = useCallback(async () => {
    if (sessionRecheckInFlight.current) return;
    // Guests hold no identity to recover; their reads are expected to be refused.
    if (!getSessionUser()) return;
    sessionRecheckInFlight.current = true;
    const endSession = () => {
      localStorage.removeItem(TOKEN_KEY);
      clearAdminSettingsAuthorization();
      setCurrentUser(null);
    };
    try {
      const token = getSessionToken();
      if (!token) {
        endSession();
        return;
      }
      const res = await base44.functions.invoke("verifySession", { token });
      const data = res?.data || res;
      if (data?.valid && data.user) {
        setCurrentUser(data.user);
        return;
      }
      endSession();
    } catch (error) {
      const status = Number(error?.response?.status ?? error?.status ?? error?.originalError?.response?.status);
      if (status === 401 || status === 409) endSession();
    } finally {
      sessionRecheckInFlight.current = false;
    }
  }, [setCurrentUser]);

  useEffect(() => {
    sessionRejectionListener = resolveSessionRejection;
    return () => {
      if (sessionRejectionListener === resolveSessionRejection) sessionRejectionListener = null;
    };
  }, [resolveSessionRejection]);

  const logout = useCallback(() => {
    // Server-side revoke: invalidate the staff session token so it can't be
    // reused from a copied/localStorage token. Fire-and-forget — logout
    // proceeds locally even if the network call fails.
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      base44.functions.invoke("verifySession", { token, action: "logout" }).catch(() => {});
    }
    localStorage.removeItem(TOKEN_KEY);
    clearAdminSettingsAuthorization();
    setCurrentUser(null);
    setInviteBlocked(false);
    setStaffLinkError("");
    // The platform login is the app's sign-in, so end that session too. It
    // redirects to the login page; no second sign-in form is ever shown.
    base44.auth.logout();
  }, [setCurrentUser]);

  const getUserFirstName = useCallback(() => {
    if (!currentUser?.full_name) return "";
    return currentUser.full_name.split(" ")[0];
  }, [currentUser]);

  // Sign-in is the platform login: retry the staff link, and only if this
  // account still has no staff record send the person to the platform login.
  const showLoginDialog = useCallback(async () => {
    const linked = await bootstrapStaffSession();
    if (!linked) base44.auth.redirectToLogin(window.location.href);
  }, [bootstrapStaffSession]);

  // Gate used by pages/components: if not logged in, start the platform
  // sign-in and return false so the caller can abort the action.
  const requireLogin = useCallback(() => {
    if (currentUser) return true;
    showLoginDialog();
    return false;
  }, [currentUser, showLoginDialog]);

  const value = {
    currentUser,
    sessionToken: currentUser ? (localStorage.getItem(TOKEN_KEY) || "") : "",
    isRegistered: !!currentUser,
    isLoading,
    logout,
    getUserFirstName,
    staffLinkError,
    inviteBlocked,
    showLoginDialog,
    requireLogin,
  };

  if (isLoading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    );
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}