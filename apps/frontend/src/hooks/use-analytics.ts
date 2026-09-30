import { useQuery } from "@tanstack/react-query";
import { analyticsApi } from "#/api/analytics";

export const monthlyAnalyticsQueryKey = (month?: string) =>
	["analytics", "monthly", month] as const;

export function useMonthlyAnalytics(month?: string) {
	return useQuery({
		queryKey: monthlyAnalyticsQueryKey(month),
		queryFn: () => analyticsApi.getMonthly(month),
	});
}
