// Isolated, synthetic registered-user context. Do not import production auth.
export const useAuth = () => ({
  currentUser: { id: "synthetic-user", email: "sips.qa@example.test", role: "admin" },
  isRegistered: true,
});
// Staff gateway session surface — without a token every staffEntities read
// silently resolves empty.
export const getSessionToken = () => "synthetic-session";
export const getSessionUser = () => ({ id: "synthetic-user", email: "sips.qa@example.test", role: "admin" });
export const getStoredAdminSettingsCapability = () => true;
export const AuthProvider = ({ children }) => children;
export default function UnusedDialog() { return null; }
