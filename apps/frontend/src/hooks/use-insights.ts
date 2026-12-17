import { useQuery } from "@tanstack/react-query";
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
