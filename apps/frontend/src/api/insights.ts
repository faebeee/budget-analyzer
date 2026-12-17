import { call } from "#/lib/api-client";

export type Cadence = "weekly" | "monthly" | "yearly";

export interface DaySpend {
	expense: number;
	income: number;
}

export interface PricePoint {
	/** First charge at this price (`YYYY-MM-DD`). */
	date: string;
	amount: number;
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
	/** Every price it has had, oldest first. */
	priceHistory: PricePoint[];
}

/** A recurring payment on the Subscriptions page. */
export interface Subscription extends RecurringPayment {
	/** Marked "not a subscription": hidden everywhere else. */
	ignored: boolean;
}

export interface CategoryForecast {
	categoryId: number;
	categoryName: string;
	monthlyLimit: number;
	/** Spent so far, as the monthly analytics count it. */
	spent: number;
	/** Recurring payments still expected this month. */
	expectedBills: number;
	/** Day-to-day spending expected for the rest of the month. */
	expectedFlexible: number;
	projected: number;
}

/** Where a month in progress is heading. */
export interface MonthForecast {
	remainingDays: number;
	spent: number;
	expectedBills: number;
	expectedFlexible: number;
	projected: number;
	categories: CategoryForecast[];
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
	/** Only for the current month, while it is in progress. */
	forecast: MonthForecast | null;
}

export const insightsApi = {
	getMonth: (month?: string) =>
		call<MonthInsights>("month_insights", { month }),
	subscriptions: () => call<Subscription[]>("list_subscriptions"),
	setRecurringIgnored: (key: string, ignored: boolean) =>
		call<void>("set_recurring_ignored", { key, ignored }),
};
