/** Overspending up to this share of the limit is orange, beyond it red. */
const OVER_TOLERANCE_PERCENT = 10;

export type BudgetState =
	| "none"
	| "unlimited"
	| "available"
	| "met"
	| "over"
	| "exceeded";

/** How a category stands against its monthly limit. */
export function budgetState(amount: number, monthlyLimit: number): BudgetState {
	// Whole cents, so summed amounts still compare equal to the limit.
	const spent = Math.round(amount * 100);
	const limit = Math.round(monthlyLimit * 100);
	if (limit <= 0) return spent > 0 ? "unlimited" : "none";
	if (spent < limit) return "available";
	if (spent === limit) return "met";
	return (spent - limit) * 100 <= limit * OVER_TOLERANCE_PERCENT
		? "over"
		: "exceeded";
}

/** The color of the budget bar (tokens in styles.css). */
export const FILL_COLOR: Record<BudgetState, string> = {
	none: "transparent",
	unlimited: "color-mix(in oklab, var(--muted-foreground) 40%, transparent)",
	available: "var(--budget-available)",
	met: "var(--budget-met)",
	over: "var(--budget-over)",
	exceeded: "var(--budget-exceeded)",
};
