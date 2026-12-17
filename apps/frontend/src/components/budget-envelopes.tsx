import type { CSSProperties } from "react";
import type { MonthlyAnalyticsCategory } from "#/api/analytics";
import { CategoryType } from "#/api/categories";
import { formatCurrency } from "#/lib/format";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

/** Spending past this share of the limit is shown as a warning. */
const CAUTION_RATIO = 0.85;

type EnvelopeState = "none" | "unlimited" | "ok" | "caution" | "full" | "over";

function envelopeState(category: MonthlyAnalyticsCategory): EnvelopeState {
	const { spent, monthlyLimit } = category;
	if (monthlyLimit <= 0) return spent > 0 ? "unlimited" : "none";
	if (spent > monthlyLimit) return "over";
	if (spent === monthlyLimit) return "full";
	return spent / monthlyLimit >= CAUTION_RATIO ? "caution" : "ok";
}

const FILL_COLOR: Record<EnvelopeState, string> = {
	none: "transparent",
	unlimited: "color-mix(in oklab, var(--muted-foreground) 40%, transparent)",
	ok: "var(--primary)",
	caution: "var(--caution)",
	full: "var(--caution)",
	over: "var(--caution)",
};

/**
 * One bar per expense category, filling toward the category's monthly limit.
 * Past the limit the bar is rescaled: a tick marks the limit and the overspend
 * continues in red. Income categories are listed below with their totals.
 */
export function BudgetEnvelopes({
	categories,
	onSelect,
}: {
	categories: MonthlyAnalyticsCategory[];
	onSelect: (category: MonthlyAnalyticsCategory) => void;
}) {
	const expenses = categories.filter(
		(category) => category.type === CategoryType.Expense,
	);
	const incomes = categories.filter(
		(category) => category.type === CategoryType.Income,
	);

	return (
		<div className="@container space-y-10">
			{expenses.length > 0 && (
				<ul className="-mx-3 grid gap-x-10 @2xl:grid-cols-2">
					{expenses.map((category, index) => (
						<li key={category.id}>
							<Envelope category={category} index={index} onSelect={onSelect} />
						</li>
					))}
				</ul>
			)}
			{incomes.length > 0 && (
				<div>
					<h3 className="mb-2 text-sm font-medium text-muted-foreground">
						{m.envelope_section_income()}
					</h3>
					<ul className="-mx-3 grid gap-x-10 @2xl:grid-cols-2">
						{incomes.map((category) => (
							<li key={category.id}>
								<button
									type="button"
									onClick={() => onSelect(category)}
									className="flex w-full items-baseline justify-between gap-4 rounded-xl px-3 py-3 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring"
								>
									<span className="truncate font-medium">{category.name}</span>
									<span className="font-display text-lg font-semibold tracking-[-0.01em] text-income tabular-nums">
										{formatCurrency(category.spent)}
									</span>
								</button>
							</li>
						))}
					</ul>
				</div>
			)}
		</div>
	);
}

function Envelope({
	category,
	index,
	onSelect,
}: {
	category: MonthlyAnalyticsCategory;
	index: number;
	onSelect: (category: MonthlyAnalyticsCategory) => void;
}) {
	const state = envelopeState(category);
	const { spent, monthlyLimit } = category;

	// Share of the track filled by the budget, and where the limit sits.
	const filled =
		state === "over"
			? (monthlyLimit / spent) * 100
			: state === "unlimited"
				? 100
				: monthlyLimit > 0
					? (spent / monthlyLimit) * 100
					: 0;
	const percent =
		monthlyLimit > 0 ? Math.round((spent / monthlyLimit) * 100) : null;
	const motion = { "--i": index } as CSSProperties;

	return (
		<button
			type="button"
			onClick={() => onSelect(category)}
			className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-2.5 rounded-xl px-3 py-3.5 text-left transition-colors hover:bg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring"
		>
			<span className="truncate font-medium">{category.name}</span>
			<span className="text-right whitespace-nowrap tabular-nums">
				<span className="font-display text-lg font-semibold tracking-[-0.01em]">
					{formatCurrency(spent)}
				</span>
				{monthlyLimit > 0 && (
					<span className="ml-1.5 text-sm text-muted-foreground">
						{m.envelope_of({ amount: formatCurrency(monthlyLimit) })}
					</span>
				)}
			</span>

			<span
				aria-hidden="true"
				className="relative col-span-2 block h-2.5 rounded-full bg-track"
			>
				<span
					className="bar-grow absolute inset-y-0 left-0 rounded-full"
					style={{
						...motion,
						width: `${Math.min(filled, 100)}%`,
						background: FILL_COLOR[state],
					}}
				/>
				{state === "over" && (
					<>
						<span
							className="bar-pop absolute inset-y-0 right-0 rounded-r-full"
							style={{
								...motion,
								left: `calc(${filled}% + 2px)`,
								background: "var(--expense)",
								transformOrigin: "left center",
							}}
						/>
						<span
							className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground"
							style={{ left: `${filled}%` }}
						/>
					</>
				)}
			</span>

			<span className="text-xs text-muted-foreground tabular-nums">
				{percent !== null ? `${percent} %` : ""}
			</span>
			<span
				className={cn(
					"text-right text-xs tabular-nums",
					state === "over"
						? "font-medium text-expense"
						: "text-muted-foreground",
				)}
			>
				{state === "over"
					? m.envelope_over({ amount: formatCurrency(spent - monthlyLimit) })
					: state === "full"
						? m.envelope_full()
						: state === "unlimited" || state === "none"
							? m.envelope_no_limit()
							: m.envelope_left({
									amount: formatCurrency(monthlyLimit - spent),
								})}
			</span>
		</button>
	);
}
