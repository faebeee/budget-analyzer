import { call } from "#/lib/api-client";

export type Cadence = "weekly" | "monthly" | "yearly";

export interface DaySpend {
	expense: number;
	income: number;
}

export interface RecurringPayment {
	/** Normalized description that groups the occurrences. */
	key: string;
	/** Description of the latest occurrence. */
	description: string;
	categoryId: number | null;
	categoryName: string | null;
	cadence: Cadence;
	occurrences: number;
	lastDate: string;
	/** Expected date of the next charge (`YYYY-MM-DD`). */
	nextDate: string;
	/** Latest amount, positive. */
	lastAmount: number;
	/** Amount before the latest price change, if the price ever changed. */
	previousAmount: number | null;
	yearlyCost: number;
	/** The next charge is well past due: the payment may have stopped. */
	overdue: boolean;
}

export interface SpendingSpike {
	categoryId: number;
	categoryName: string;
	/** Spent this month up to the reference day. */
	spent: number;
	/** Average spent by the same day in the previous months. */
	baseline: number;
	/** Average spent in a whole month over the previous months. */
	monthlyAverage: number;
}

export interface DuplicateCharge {
	description: string;
	date: string;
	amount: number;
	transactionIds: number[];
}

export interface MonthInsights {
	month: string;
	previousMonth: string;
	daysInMonth: number;
	/** Today in the current month, the last day in a past month, 0 in a future one. */
	referenceDay: number;
	/** Spending per day; index 0 is the 1st. */
	daily: DaySpend[];
	/** Expense per day of the previous month. */
	previousDaily: number[];
	recurring: RecurringPayment[];
	spikes: SpendingSpike[];
	duplicates: DuplicateCharge[];
}

export const insightsApi = {
	getMonth: (month?: string) =>
		call<MonthInsights>("month_insights", { month }),
};
