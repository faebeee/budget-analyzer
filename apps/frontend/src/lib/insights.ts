import { useEffect, useSyncExternalStore } from "react";
import type { Cadence, MonthInsights, RecurringPayment } from "#/api/insights";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

export type InsightKind =
	| "spike"
	| "forecast"
	| "price"
	| "stopped"
	| "duplicate";

export interface Insight {
	/** Stable across reloads, so "done" can be remembered. */
	id: string;
	kind: InsightKind;
	title: string;
	body: string;
	/** What acting on it keeps per year, if it is a saving. */
	yearlySaving: number | null;
	/** A one-time amount (a duplicate charge), if any. */
	onceAmount: number | null;
	link:
		| { to: "/category/$categoryId"; categoryId: number }
		| { to: "/transactions" }
		| { to: "/insights"; hash: "recurring" };
}

const PERIODS_PER_YEAR: Record<Cadence, number> = {
	weekly: 52,
	monthly: 12,
	yearly: 1,
};

/** A category is only flagged once the forecast overshoots by this much. */
const MIN_FORECAST_OVERSHOOT = 10;

const dateFormatter = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
});

/** `YYYY-MM-DD` (or a stored date-time) → "Dec 13". */
export function formatShortDate(value: string): string {
	const [year, month, day] = value.slice(0, 10).split("-").map(Number);
	return dateFormatter.format(new Date(year, month - 1, day));
}

export function cadenceLabel(cadence: Cadence): string {
	return cadence === "weekly"
		? m.cadence_weekly()
		: cadence === "monthly"
			? m.cadence_monthly()
			: m.cadence_yearly();
}

export function insightKindLabel(kind: InsightKind): string {
	switch (kind) {
		case "spike":
			return m.insight_kind_spike();
		case "forecast":
			return m.insight_kind_forecast();
		case "price":
			return m.insight_kind_price();
		case "stopped":
			return m.insight_kind_stopped();
		case "duplicate":
			return m.insight_kind_duplicate();
	}
}

/** A readable name for a recurring payment: its latest description. */
export function recurringName(payment: RecurringPayment): string {
	return payment.description;
}

/** The suggestions shown on the Insights page, most valuable first. */
export function buildInsights(data: MonthInsights): Insight[] {
	const insights: Insight[] = [];

	for (const spike of data.spikes) {
		const percent = Math.round((spike.spent / spike.baseline - 1) * 100);
		insights.push({
			id: `spike:${data.month}:${spike.categoryId}`,
			kind: "spike",
			title: m.insight_spike_title({ category: spike.categoryName, percent }),
			body: m.insight_spike_body({
				spent: formatCurrency(spike.spent),
				usual: formatCurrency(spike.baseline),
			}),
			yearlySaving: (spike.spent - spike.baseline) * 12,
			onceAmount: null,
			link: { to: "/category/$categoryId", categoryId: spike.categoryId },
		});
	}

	for (const category of data.forecast?.categories ?? []) {
		const over = category.projected - category.monthlyLimit;
		if (
			category.monthlyLimit <= 0 ||
			category.spent > category.monthlyLimit ||
			over < MIN_FORECAST_OVERSHOOT
		) {
			continue;
		}
		insights.push({
			id: `forecast:${data.month}:${category.categoryId}`,
			kind: "forecast",
			title: m.insight_forecast_title({
				category: category.categoryName,
				amount: formatCurrency(over),
			}),
			body:
				category.expectedBills > 0
					? m.insight_forecast_body_bills({
							spent: formatCurrency(category.spent),
							limit: formatCurrency(category.monthlyLimit),
							bills: formatCurrency(category.expectedBills),
							projected: formatCurrency(category.projected),
						})
					: m.insight_forecast_body({
							spent: formatCurrency(category.spent),
							limit: formatCurrency(category.monthlyLimit),
							projected: formatCurrency(category.projected),
						}),
			yearlySaving: null,
			onceAmount: over,
			link: { to: "/category/$categoryId", categoryId: category.categoryId },
		});
	}

	for (const payment of data.recurring) {
		const previous = payment.previousAmount;
		if (payment.overdue) {
			if (payment.cadence === "yearly") continue;
			insights.push({
				id: `stopped:${payment.key}:${payment.lastDate}`,
				kind: "stopped",
				title: m.insight_stopped_title({ name: recurringName(payment) }),
				body: m.insight_stopped_body({
					last: formatShortDate(payment.lastDate),
					next: formatShortDate(payment.nextDate),
				}),
				yearlySaving: null,
				onceAmount: null,
				link: { to: "/insights", hash: "recurring" },
			});
		} else if (previous !== null && payment.lastAmount > previous) {
			const increase = payment.lastAmount - previous;
			insights.push({
				id: `price:${payment.key}:${payment.lastDate}`,
				kind: "price",
				title: m.insight_price_title({
					name: recurringName(payment),
					amount: formatCurrency(increase),
				}),
				body: m.insight_price_body({
					from: formatCurrency(previous),
					to: formatCurrency(payment.lastAmount),
					cadence: cadenceLabel(payment.cadence),
				}),
				yearlySaving: increase * PERIODS_PER_YEAR[payment.cadence],
				onceAmount: null,
				link: { to: "/insights", hash: "recurring" },
			});
		}
	}

	for (const duplicate of data.duplicates) {
		const extra = duplicate.transactionIds.length - 1;
		insights.push({
			id: `duplicate:${duplicate.transactionIds.join("-")}`,
			kind: "duplicate",
			title: m.insight_duplicate_title({ name: duplicate.description }),
			body: m.insight_duplicate_body({
				count: duplicate.transactionIds.length,
				amount: formatCurrency(duplicate.amount),
				date: formatShortDate(duplicate.date),
			}),
			yearlySaving: null,
			onceAmount: duplicate.amount * extra,
			link: { to: "/transactions" },
		});
	}

	const value = (insight: Insight) =>
		insight.yearlySaving ?? insight.onceAmount ?? 0;
	return insights.sort((a, b) => value(b) - value(a));
}

/** Recurring payments due in the next `days` days, soonest first. */
export function upcomingPayments(
	data: MonthInsights,
	today: Date,
	days = 31,
): RecurringPayment[] {
	const start = new Date(
		today.getFullYear(),
		today.getMonth(),
		today.getDate(),
	);
	const end = new Date(start);
	end.setDate(end.getDate() + days);
	return data.recurring
		.filter((payment) => {
			if (payment.overdue) return false;
			const [y, mo, d] = payment.nextDate.split("-").map(Number);
			const next = new Date(y, mo - 1, d);
			return next >= start && next <= end;
		})
		.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

/** What the active recurring payments cost in an average month. */
export function fixedMonthlyCost(data: MonthInsights): number {
	return data.recurring
		.filter((payment) => !payment.overdue)
		.reduce((sum, payment) => sum + payment.yearlyCost / 12, 0);
}

// ------------------------------------------------------------- done state

const DONE_KEY = "insights-done";
const doneListeners = new Set<() => void>();
let doneIds: ReadonlySet<string> = readDone();
/** In the demo, "done" is forgotten on exit: its ids can match real ones. */
let doneInDemo = false;

function readDone(): ReadonlySet<string> {
	try {
		const value = JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]");
		return new Set(Array.isArray(value) ? value : []);
	} catch {
		return new Set();
	}
}

/** Marks an insight as acted on (or not). Remembered on this device. */
export function setInsightDone(id: string, done: boolean) {
	const next = new Set(doneIds);
	if (done) next.add(id);
	else next.delete(id);
	doneIds = next;
	if (!doneInDemo) localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
	for (const listener of doneListeners) listener();
}

/** Keeps the demo's done insights apart from those of real databases. */
export function useDoneInsightsScope(demo: boolean) {
	useEffect(() => {
		if (demo === doneInDemo) return;
		doneInDemo = demo;
		doneIds = demo ? new Set() : readDone();
		for (const listener of doneListeners) listener();
	}, [demo]);
}

function subscribeDone(listener: () => void) {
	doneListeners.add(listener);
	return () => doneListeners.delete(listener);
}

export function useDoneInsights(): ReadonlySet<string> {
	return useSyncExternalStore(subscribeDone, () => doneIds);
}
