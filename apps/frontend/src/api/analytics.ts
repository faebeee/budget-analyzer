import type { CategoryType } from "#/api/categories";
import { apiClient } from "#/lib/api-client";

export interface MonthlyAnalyticsCategory {
	id: number;
	name: string;
	type: CategoryType;
	monthlyLimit: number;
	spent: number;
}

export interface MonthlyAnalyticsTotals {
	income: number;
	expense: number;
	net: number;
}

export interface MonthlyAnalyticsResponse {
	month: string;
	categories: MonthlyAnalyticsCategory[];
	totals: MonthlyAnalyticsTotals;
}

const BASE_PATH = "/analytics";

export const analyticsApi = {
	getMonthly: (month?: string) =>
		apiClient.get<MonthlyAnalyticsResponse>(
			month
				? `${BASE_PATH}/monthly?month=${encodeURIComponent(month)}`
				: `${BASE_PATH}/monthly`,
		),
};
