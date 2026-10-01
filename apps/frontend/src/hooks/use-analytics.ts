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

export const yearlyAnalyticsQueryKey = (year?: string) =>
	["analytics", "yearly", year] as const;

export function useYearlyAnalytics(year?: string) {
	return useQuery({
		queryKey: yearlyAnalyticsQueryKey(year),
		queryFn: () => analyticsApi.getYearly(year),
	});
}
