import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/EmailGate";
import { mediaCall } from "./mediaClient";

const EMPTY = { can: {}, company: { name: "", logo_url: "" }, tags: [], tag_library: [], capture: { location: true }, storage: { photos: "" } };

// What this person may do with photos, and their company's tags and choices.
export function useMediaSetup() {
  const { currentUser } = useAuth();
  const { data } = useQuery({
    queryKey: ["media", "setup", currentUser?.email],
    queryFn: () => mediaCall("bootstrap"),
    enabled: Boolean(currentUser),
    staleTime: 5 * 60_000,
  });
  return data || EMPTY;
}