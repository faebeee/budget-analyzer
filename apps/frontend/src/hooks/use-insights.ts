import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { insightsApi } from "#/api/insights";

export const monthInsightsQueryKey = (month?: string) =>
	["transactions", "insights", month] as const;

/**
 * Insights are derived from transactions, so they live under the
 * `transactions` key and refresh whenever a transaction changes.
 */
export function useMonthInsights(month?: string) {
	return useQuery({
		queryKey: monthInsightsQueryKey(month),
		queryFn: () => insightsApi.getMonth(month),
	});
}

export function useSubscriptions() {
	return useQuery({
		queryKey: ["transactions", "subscriptions"] as const,
		queryFn: insightsApi.subscriptions,
	});
}

/** Hiding a payment changes insights and forecasts too. */
export function useSetRecurringIgnored() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ key, ignored }: { key: string; ignored: boolean }) =>
			insightsApi.setRecurringIgnored(key, ignored),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: ["transactions"] }),
	});
}
