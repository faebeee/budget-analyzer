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

export interface MonthlyYearlyContribution {
	id: number;
	description: string;
	categoryId: number | null;
	categoryName: string | null;
	originalAmount: number;
	originalDate: string;
	proratedAmount: number;
}

export interface MonthlyAnalyticsResponse {
	month: string;
	categories: MonthlyAnalyticsCategory[];
	totals: MonthlyAnalyticsTotals;
	yearlyContributions: MonthlyYearlyContribution[];
}

export interface YearlyAnalyticsMonth {
	month: string;
	income: number;
	expense: number;
	net: number;
}

export interface YearlyAnalyticsTotals {
	income: number;
	expense: number;
	net: number;
}

export interface YearlyAnalyticsCategory {
	id: number;
	name: string;
	type: CategoryType;
	monthlyLimit: number;
	spentByMonth: number[];
}

export interface YearlyAnalyticsResponse {
	year: string;
	months: YearlyAnalyticsMonth[];
	categories: YearlyAnalyticsCategory[];
	totals: YearlyAnalyticsTotals;
}

const BASE_PATH = "/analytics";

export const analyticsApi = {
	getMonthly: (month?: string) =>
		apiClient.get<MonthlyAnalyticsResponse>(
			month
				? `${BASE_PATH}/monthly?month=${encodeURIComponent(month)}`
				: `${BASE_PATH}/monthly`,
		),
	getYearly: (year?: string) =>
		apiClient.get<YearlyAnalyticsResponse>(
			year
				? `${BASE_PATH}/yearly?year=${encodeURIComponent(year)}`
				: `${BASE_PATH}/yearly`,
		),
};
