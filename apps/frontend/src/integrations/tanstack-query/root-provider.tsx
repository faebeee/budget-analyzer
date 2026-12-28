import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { offerReport } from "#/lib/error-toast";

export function getContext() {
	const queryClient = new QueryClient({
		queryCache: new QueryCache({ onError: offerReport }),
		mutationCache: new MutationCache({ onError: offerReport }),
		// All data is local. By default, requests wait for an internet connection.
		defaultOptions: {
			queries: { networkMode: "always" },
			mutations: { networkMode: "always" },
		},
	});

	return {
		queryClient,
	};
}
export default function TanstackQueryProvider() {}
