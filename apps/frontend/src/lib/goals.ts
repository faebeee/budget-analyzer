/**
 * The arithmetic behind savings goals: the plan, where the goal stands
 * today, the pace of recent contributions and where that pace leads. Pure
 * functions without UI imports, so the form can preview them while typing.
 *
 * Durations are counted in calendar months: from 21 December to 21 June is
 * exactly 6, and days in between count as a share of an average month.
 */
import type { Goal } from "#/api/goals";

/** How many complete months the pace is averaged over. */
export const PACE_MONTHS = 6;
/** Durations offered in the form, in months. */
export const DURATION_PRESETS = [6, 12, 24, 60, 120] as const;

const AVERAGE_MONTH_DAYS = 365.25 / 12;
const DAY_MS = 24 * 60 * 60 * 1000;

export type GoalStatus =
	| "reached"
	| "overdue"
	| "ahead"
	| "onTrack"
	| "behind"
	| "untracked";

export interface GoalSummary {
	/** Tracked through a category. Without one only the plan is known. */
	tracked: boolean;
	saved: number;
	/** Still to save, never below zero. */
	remaining: number;
	/** Share of the target saved, from 0 to 1. */
	progress: number;
	/** Months from the start to the target date. */
	months: number;
	/** What the plan asks for each month. */
	perMonth: number;
	/** Where the plan says the goal should stand today. */
	planNow: number;
	/** Saved minus the plan; positive when ahead. Null when untracked. */
	difference: number | null;
	/** Average contribution of the last complete months. */
	pace: number | null;
	/** Months until the target date, never below zero. */
	monthsLeft: number;
	/** Per month needed from today to still make it. */
	catchUp: number | null;
	/** Saved at the target date if the pace continues. */
	projectedAtTarget: number | null;
	/** When the pace reaches the target; null when it never does. */
	projectedReach: Date | null;
	status: GoalStatus;
}

/** `YYYY-MM-DD` (or a stored date-time) as a local date at midnight. */
export function parseDate(value: string): Date {
	const [year, month, day] = value.slice(0, 10).split("-").map(Number);
	return new Date(year, month - 1, day);
}

/** A date as `YYYY-MM-DD`. */
export function toIsoDate(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** A date's `YYYY-MM`. */
export function monthKey(date: Date): string {
	return toIsoDate(date).slice(0, 7);
}

function monthIndex(date: Date): number {
	return date.getFullYear() * 12 + date.getMonth();
}

function startOfDay(date: Date): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Months from `from` to `to`, counting days as a share of a month. */
export function monthsBetween(from: Date, to: Date): number {
	const whole = monthIndex(to) - monthIndex(from);
	// The same day of the month a whole number of months later; for the
	// 31st in a shorter month, the month's last day.
	const anchor = new Date(
		from.getFullYear(),
		from.getMonth() + whole,
		Math.min(
			from.getDate(),
			new Date(from.getFullYear(), from.getMonth() + whole + 1, 0).getDate(),
		),
	);
	return (
		whole + (to.getTime() - anchor.getTime()) / DAY_MS / AVERAGE_MONTH_DAYS
	);
}

/** `date` plus a (possibly fractional) number of months. */
export function addMonths(date: Date, months: number): Date {
	const whole = Math.floor(months);
	const lastDay = new Date(
		date.getFullYear(),
		date.getMonth() + whole + 1,
		0,
	).getDate();
	const shifted = new Date(
		date.getFullYear(),
		date.getMonth() + whole,
		Math.min(date.getDate(), lastDay),
	);
	return new Date(
		shifted.getTime() + (months - whole) * AVERAGE_MONTH_DAYS * DAY_MS,
	);
}

/** What the plan asks for each month, before anything is tracked. */
export function plannedPerMonth(
	target: number,
	startingAmount: number,
	startDate: Date,
	targetDate: Date,
): number {
	const months = monthsBetween(startDate, targetDate);
	if (months <= 0) return 0;
	return Math.max(0, target - startingAmount) / months;
}

type GoalFields = Pick<
	Goal,
	| "target"
	| "startingAmount"
	| "category"
	| "startDate"
	| "targetDate"
	| "achievedAt"
	| "contributions"
>;

function planAt(goal: GoalFields, perMonth: number, date: Date): number {
	const start = parseDate(goal.startDate);
	const elapsed = Math.max(0, monthsBetween(start, date));
	return Math.min(
		Math.max(goal.target, goal.startingAmount),
		goal.startingAmount + perMonth * elapsed,
	);
}

/** Where a goal stands on `today`. */
export function summarizeGoal(
	goal: GoalFields,
	today = new Date(),
): GoalSummary {
	const now = startOfDay(today);
	const start = parseDate(goal.startDate);
	const end = parseDate(goal.targetDate);
	const tracked = goal.category !== null;

	const contributed = goal.contributions.reduce(
		(total, entry) => total + entry.amount,
		0,
	);
	const saved = goal.startingAmount + contributed;
	const remaining = Math.max(0, goal.target - saved);
	const months = monthsBetween(start, end);
	const perMonth = plannedPerMonth(
		goal.target,
		goal.startingAmount,
		start,
		end,
	);
	const planNow = planAt(goal, perMonth, now);
	const monthsLeft = Math.max(0, monthsBetween(now, end));

	const pace = tracked ? averagePace(goal, now) : null;
	const reached = goal.achievedAt !== null || saved >= goal.target;

	let projectedAtTarget: number | null = null;
	let projectedReach: Date | null = null;
	if (tracked && pace !== null) {
		projectedAtTarget = saved + pace * monthsLeft;
		if (reached) {
			projectedReach = now;
		} else if (pace > 0) {
			projectedReach = addMonths(now, remaining / pace);
		}
	}

	const difference = tracked ? saved - planNow : null;
	let status: GoalStatus;
	if (reached) {
		status = "reached";
	} else if (now > end) {
		status = "overdue";
	} else if (difference === null) {
		status = "untracked";
	} else {
		// Within half a month's saving (or 1 % of the target) is on track.
		const tolerance = Math.max(perMonth / 2, goal.target / 100);
		status =
			difference > tolerance
				? "ahead"
				: difference < -tolerance
					? "behind"
					: "onTrack";
	}

	return {
		tracked,
		saved,
		remaining,
		progress:
			goal.target > 0 ? Math.min(1, Math.max(0, saved / goal.target)) : 0,
		months,
		perMonth,
		planNow,
		difference,
		pace,
		monthsLeft,
		catchUp: reached
			? 0
			: tracked && monthsLeft > 0
				? remaining / Math.max(1, monthsLeft)
				: null,
		projectedAtTarget,
		projectedReach,
		status,
	};
}

/**
 * The average contribution of the complete months (up to `PACE_MONTHS`)
 * since the start; in the first month, what came in so far.
 */
function averagePace(goal: GoalFields, now: Date): number | null {
	const byMonth = new Map(
		goal.contributions.map((entry) => [entry.month, entry.amount]),
	);
	const current = monthIndex(now);
	const first = Math.max(
		monthIndex(parseDate(goal.startDate)),
		current - PACE_MONTHS,
	);
	if (first > current) return null;
	if (first === current) {
		const amount = byMonth.get(monthKey(now)) ?? 0;
		return amount !== 0 ? amount : null;
	}
	let total = 0;
	for (let index = first; index < current; index++) {
		total += byMonth.get(monthKeyOf(index)) ?? 0;
	}
	return total / (current - first);
}

function monthKeyOf(index: number): string {
	const year = Math.floor(index / 12);
	return `${year}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export interface GoalChartPoint {
	/** Milliseconds since the epoch. */
	time: number;
	plan?: number;
	actual?: number;
	projection?: number;
}

export interface GoalChart {
	points: GoalChartPoint[];
	/** Where the axis puts its labels. */
	ticks: number[];
	/** Whether the ticks mark years (else months). */
	yearTicks: boolean;
	today: number;
	start: number;
	end: number;
}

/**
 * The plan from start to target date, the saved amount up to today and, from
 * today, the projection at the current pace until it reaches the target.
 */
export function buildGoalChart(
	goal: GoalFields,
	summary: GoalSummary,
	today = new Date(),
): GoalChart {
	const now = startOfDay(today);
	const start = parseDate(goal.startDate);
	const target = parseDate(goal.targetDate);

	// Past the target date when the projection runs late, but not forever.
	let end = target;
	const reach = summary.projectedReach;
	if (summary.status !== "reached" && reach && reach > end) {
		const limit = addMonths(target, Math.max(12, summary.months / 2));
		end = reach < limit ? reach : limit;
	}
	if (now > end) end = addMonths(now, 1);

	const times = new Set<number>([
		start.getTime(),
		target.getTime(),
		end.getTime(),
	]);
	if (now > start && now < end) times.add(now.getTime());
	if (reach && reach > now && reach <= end) times.add(reach.getTime());
	const monthStarts: number[] = [];
	for (
		let month = new Date(start.getFullYear(), start.getMonth() + 1, 1);
		month <= end;
		month = new Date(month.getFullYear(), month.getMonth() + 1, 1)
	) {
		times.add(month.getTime());
		monthStarts.push(month.getTime());
	}

	// Saved before each month: the starting amount plus earlier months.
	const contributions = [...goal.contributions].sort((a, b) =>
		a.month.localeCompare(b.month),
	);
	const savedBefore = (date: Date) => {
		const key = monthKey(date);
		let total = goal.startingAmount;
		for (const entry of contributions) {
			if (entry.month >= key) break;
			total += entry.amount;
		}
		return total;
	};

	const showProjection =
		summary.tracked &&
		summary.status !== "reached" &&
		summary.pace !== null &&
		summary.pace > 0;
	const points = [...times]
		.sort((a, b) => a - b)
		.map((time) => {
			const date = new Date(time);
			const point: GoalChartPoint = { time };
			if (date <= target) point.plan = planAt(goal, summary.perMonth, date);
			if (summary.tracked && date <= now) {
				point.actual =
					time === now.getTime() ? summary.saved : savedBefore(date);
			}
			if (showProjection && date >= now && (!reach || date <= reach)) {
				point.projection = Math.min(
					goal.target,
					summary.saved + (summary.pace ?? 0) * monthsBetween(now, date),
				);
			}
			return point;
		});

	const span = monthsBetween(start, end);
	const yearTicks = span > 36;
	const ticks = monthStarts.filter((time) => {
		const month = new Date(time).getMonth();
		if (!yearTicks) return span <= 14 || month % 3 === 0;
		return (
			month === 0 && (span <= 120 || new Date(time).getFullYear() % 2 === 0)
		);
	});

	return {
		points,
		ticks,
		yearTicks,
		today: now.getTime(),
		start: start.getTime(),
		end: end.getTime(),
	};
}

export interface GoalMonth {
	/** `YYYY-MM`. */
	month: string;
	amount: number;
}

/** Each month from the start up to this one, with what went in. */
export function goalMonths(goal: GoalFields, today = new Date()): GoalMonth[] {
	const byMonth = new Map(
		goal.contributions.map((entry) => [entry.month, entry.amount]),
	);
	const first = monthIndex(parseDate(goal.startDate));
	const last = Math.min(
		monthIndex(startOfDay(today)),
		monthIndex(parseDate(goal.targetDate)),
	);
	const months: GoalMonth[] = [];
	for (let index = first; index <= last; index++) {
		const month = monthKeyOf(index);
		months.push({ month, amount: byMonth.get(month) ?? 0 });
	}
	return months;
}
