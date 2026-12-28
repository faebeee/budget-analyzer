import { describe, expect, it } from "vitest";
import {
	addMonths,
	buildGoalChart,
	goalMonths,
	monthsBetween,
	parseDate,
	plannedPerMonth,
	summarizeGoal,
	toIsoDate,
} from "#/lib/goals";
import { category } from "#/tests/app";

/** 1200 in a year: 100 a month. */
const goal = {
	target: 1200,
	startingAmount: 0,
	category: category(1, "Savings"),
	startDate: "2026-01-01",
	targetDate: "2027-01-01",
	achievedAt: null,
	contributions: [] as { month: string; amount: number }[],
};
const saving = (...amounts: number[]) =>
	amounts.map((amount, index) => ({
		month: `2026-${String(index + 1).padStart(2, "0")}`,
		amount,
	}));
const july = parseDate("2026-07-01");

describe("months", () => {
	const between = (from: string, to: string) =>
		monthsBetween(parseDate(from), parseDate(to));

	it("counts whole calendar months exactly, also across a clock change", () => {
		expect(between("2026-12-21", "2027-06-21")).toBe(6);
		expect(between("2026-01-31", "2026-02-28")).toBe(1);
		expect(between("2026-06-01", "2026-01-01")).toBe(-5);
	});

	it("counts days as a share of a month", () => {
		expect(between("2026-01-01", "2026-01-16")).toBeCloseTo(0.49, 2);
	});

	it("adds months without skipping short ones", () => {
		const added = (from: string, months: number) =>
			toIsoDate(addMonths(parseDate(from), months));
		expect(added("2026-01-31", 1)).toBe("2026-02-28");
		expect(added("2026-11-15", 3)).toBe("2027-02-15");
	});
});

describe("plannedPerMonth", () => {
	const plan = (target: number, starting: number, end: string) =>
		plannedPerMonth(target, starting, parseDate("2026-01-01"), parseDate(end));

	it("spreads what is missing over the months", () => {
		expect(plan(1200, 0, "2027-01-01")).toBe(100);
		expect(plan(1200, 600, "2027-01-01")).toBe(50);
	});

	it("is zero when nothing is missing or there is no time", () => {
		expect(plan(1200, 2000, "2027-01-01")).toBe(0);
		expect(plan(1200, 0, "2026-01-01")).toBe(0);
	});
});

describe("summarizeGoal", () => {
	it("is on track when the plan is followed", () => {
		const summary = summarizeGoal(
			{ ...goal, contributions: saving(100, 100, 100, 100, 100, 100) },
			july,
		);
		expect(summary).toMatchObject({
			status: "onTrack",
			saved: 600,
			remaining: 600,
			progress: 0.5,
			planNow: 600,
			difference: 0,
			pace: 100,
			monthsLeft: 6,
			catchUp: 100,
			projectedAtTarget: 1200,
		});
		expect(summary.projectedReach).toEqual(parseDate("2027-01-01"));
	});

	it("tells ahead from behind", () => {
		const status = (amount: number) =>
			summarizeGoal({ ...goal, contributions: saving(amount) }, july).status;
		expect(status(700)).toBe("ahead");
		expect(status(640)).toBe("onTrack");
		expect(status(500)).toBe("behind");
	});

	it("averages the pace over months without savings too", () => {
		const summary = summarizeGoal(
			{ ...goal, contributions: saving(300) },
			july,
		);
		expect(summary.pace).toBe(50);
		expect(summary.catchUp).toBe(150);
	});

	it("never reaches the goal without a pace", () => {
		const summary = summarizeGoal(goal, july);
		expect(summary.pace).toBe(0);
		expect(summary.projectedReach).toBeNull();
	});

	it("is reached by the amount or by hand", () => {
		const byAmount = { ...goal, contributions: saving(1500) };
		expect(summarizeGoal(byAmount, july)).toMatchObject({
			status: "reached",
			progress: 1,
			remaining: 0,
			catchUp: 0,
		});
		const byHand = { ...goal, achievedAt: "2026-05-01T00:00:00" };
		expect(summarizeGoal(byHand, july).status).toBe("reached");
	});

	it("is overdue after the target date", () => {
		expect(summarizeGoal(goal, parseDate("2027-01-02"))).toMatchObject({
			status: "overdue",
			monthsLeft: 0,
			catchUp: null,
		});
	});

	it("only knows the plan without a category", () => {
		expect(summarizeGoal({ ...goal, category: null }, july)).toMatchObject({
			status: "untracked",
			perMonth: 100,
			difference: null,
			pace: null,
		});
	});
});

describe("chart and months", () => {
	it("draws the plan, the past and the projection", () => {
		const tracked = { ...goal, contributions: saving(50, 50, 50, 50, 50, 50) };
		const summary = summarizeGoal(tracked, july);
		const chart = buildGoalChart(tracked, summary, july);
		const at = (date: string) =>
			chart.points.find((point) => point.time === parseDate(date).getTime());

		expect(at("2026-01-01")).toMatchObject({ plan: 0, actual: 0 });
		expect(at("2026-07-01")).toMatchObject({
			plan: 600,
			actual: 300,
			projection: 300,
		});
		expect(at("2026-08-01")?.actual).toBeUndefined();
		// Too slow: the axis goes on past the target date.
		expect(chart.end).toBeGreaterThan(parseDate("2027-01-01").getTime());
		const times = chart.points.map((point) => point.time);
		expect(times).toEqual([...times].sort((a, b) => a - b));
	});

	it("lists every month up to today, empty ones included", () => {
		const months = goalMonths(
			{ ...goal, contributions: [{ month: "2026-02", amount: 20 }] },
			parseDate("2026-03-15"),
		);
		expect(months).toEqual([
			{ month: "2026-01", amount: 0 },
			{ month: "2026-02", amount: 20 },
			{ month: "2026-03", amount: 0 },
		]);
	});
});
