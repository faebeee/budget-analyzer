import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsApi, type UpdateSettingsInput } from "#/api/settings";

export const settingsQueryKey = ["settings"] as const;

export function useSettings() {
	return useQuery({
		queryKey: settingsQueryKey,
		queryFn: settingsApi.get,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

export function useUpdateSettings() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateSettingsInput) => settingsApi.update(input),
		onSuccess: (settings) => {
			queryClient.setQueryData(settingsQueryKey, settings);
		},
	});
}
