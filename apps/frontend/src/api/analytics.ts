import type { CategoryType } from "#/api/categories";
import { call } from "#/lib/api-client";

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

export const analyticsApi = {
	getMonthly: (month?: string) =>
		call<MonthlyAnalyticsResponse>("monthly_analytics", { month }),
	getYearly: (year?: string) =>
		call<YearlyAnalyticsResponse>("yearly_analytics", { year }),
};
