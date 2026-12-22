import { QueryClient } from '@tanstack/react-query';


export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			// A page revisited within a minute reuses what it already loaded
			// instead of re-reading the same rows on every navigation.
			staleTime: 60_000,
			gcTime: 5 * 60_000,
			// A rate-limited read is already backed off by the request governor;
			// retrying it here would stack a second burst on a saturated budget.
			retry: (failureCount, error) => {
				const status = error?.status ?? error?.response?.status;
				if (status === 429 || status === 401 || status === 403) return false;
				return failureCount < 1;
			},
		},
	},
});