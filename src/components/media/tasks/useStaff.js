import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/auth/EmailGate";
import { loadAuthorizedUserDirectory } from "@/components/user/authorizedUserDirectoryPersistence";

// Everyone a task can be given to.
export function useStaff() {
  const { currentUser, sessionToken } = useAuth();
  const { data } = useQuery({
    queryKey: ["staffDirectory", currentUser?.email],
    queryFn: () => loadAuthorizedUserDirectory({ sessionToken }),
    enabled: Boolean(sessionToken),
    staleTime: 5 * 60_000,
  });
  return data?.users || [];
}