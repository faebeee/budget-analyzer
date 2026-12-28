import { describe, expect, it } from "vitest";
import type { MonthInsights, RecurringPayment } from "#/api/insights";
import {
	buildInsights,
	fixedMonthlyCost,
	upcomingPayments,
} from "#/lib/insights";

function payment(patch: Partial<RecurringPayment>): RecurringPayment {
	return {
		key: "netflix",
		description: "Netflix",
		categoryId: null,
		categoryName: null,
		cadence: "monthly",
		occurrences: 5,
		lastDate: "2026-12-05",
		nextDate: "2027-01-05",
		lastAmount: 20,
		previousAmount: null,
		yearlyCost: 240,
		overdue: false,
		priceHistory: [],
		...patch,
	};
}

function month(patch: Partial<MonthInsights>): MonthInsights {
	return {
		month: "2026-12",
		previousMonth: "2026-11",
		daysInMonth: 31,
		referenceDay: 10,
		daily: [],
		previousDaily: [],
		recurring: [],
		spikes: [],
		duplicates: [],
		forecast: null,
		...patch,
	};
}

const recurringInsight = (patch: Partial<RecurringPayment>) =>
	buildInsights(month({ recurring: [payment(patch)] }));

describe("buildInsights", () => {
	it("is empty when nothing stands out", () => {
		expect(recurringInsight({})).toEqual([]);
	});

	it("values a price increase per year", () => {
		const [insight] = recurringInsight({ previousAmount: 15 });
		expect(insight).toMatchObject({ kind: "price", yearlySaving: 60 });
		expect(recurringInsight({ previousAmount: 25 })).toEqual([]);
	});

	it("reports stopped payments, except yearly ones", () => {
		expect(recurringInsight({ overdue: true })[0].kind).toBe("stopped");
		expect(recurringInsight({ overdue: true, cadence: "yearly" })).toEqual([]);
	});

	it("warns only about limits that will be clearly passed", () => {
		const kinds = (spent: number, projected: number, monthlyLimit = 100) =>
			buildInsights(
				month({
					forecast: {
						remainingDays: 5,
						spent,
						expectedBills: 0,
						expectedFlexible: 0,
						projected,
						categories: [
							{
								categoryId: 1,
								categoryName: "Food",
								monthlyLimit,
								spent,
								expectedBills: 0,
								expectedFlexible: 0,
								projected,
							},
						],
					},
				}),
			).map((insight) => insight.kind);
		expect(kinds(80, 130)).toEqual(["forecast"]);
		expect(kinds(80, 105)).toEqual([]);
		expect(kinds(120, 150)).toEqual([]);
		expect(kinds(80, 130, 0)).toEqual([]);
	});

	it("puts the most valuable first", () => {
		const insights = buildInsights(
			month({
				recurring: [payment({ previousAmount: 19 })],
				spikes: [
					{
						categoryId: 1,
						categoryName: "Food",
						spent: 300,
						baseline: 200,
						monthlyAverage: 400,
					},
				],
				duplicates: [
					{
						description: "Shop",
						date: "2026-12-01",
						amount: 50,
						transactionIds: [1, 2, 3],
					},
				],
			}),
		);
		expect(
			insights.map((i) => [i.kind, i.yearlySaving ?? i.onceAmount]),
		).toEqual([
			["spike", 1200],
			["duplicate", 100],
			["price", 12],
		]);
	});
});

describe("recurring payments", () => {
	const data = month({
		recurring: [
			payment({ key: "late", nextDate: "2027-01-20" }),
			payment({ key: "soon", nextDate: "2026-12-10" }),
			payment({ key: "past", nextDate: "2026-12-09" }),
			payment({ key: "far", nextDate: "2027-03-01" }),
			payment({ key: "stopped", nextDate: "2026-12-12", overdue: true }),
		],
	});

	it("lists what is due from today on, soonest first", () => {
		const today = new Date(2026, 11, 10, 15);
		const keys = (days: number) =>
			upcomingPayments(data, today, days).map((p) => p.key);
		expect(keys(41)).toEqual(["soon", "late"]);
		expect(keys(40)).toEqual(["soon"]);
	});

	it("leaves stopped payments out of the fixed cost", () => {
		expect(fixedMonthlyCost(data)).toBe(80);
	});
});
