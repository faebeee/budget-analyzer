import type { CSSProperties } from "react";
import type { MonthlyAnalyticsCategory } from "#/api/analytics";
import { CategoryType } from "#/api/categories";
import type { CategoryForecast, MonthForecast } from "#/api/insights";
import { formatCurrency } from "#/lib/format";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

/** Overspending up to this share of the limit is orange, beyond it red. */
const OVER_TOLERANCE_PERCENT = 10;

type EnvelopeState =
	| "none"
	| "unlimited"
	| "available"
	| "met"
	| "over"
	| "exceeded";

function envelopeState(category: MonthlyAnalyticsCategory): EnvelopeState {
	// Whole cents, so summed amounts still compare equal to the limit.
	const spent = Math.round(category.spent * 100);
	const limit = Math.round(category.monthlyLimit * 100);
	if (limit <= 0) return spent > 0 ? "unlimited" : "none";
	if (spent < limit) return "available";
	if (spent === limit) return "met";
	return (spent - limit) * 100 <= limit * OVER_TOLERANCE_PERCENT
		? "over"
		: "exceeded";
}

const FILL_COLOR: Record<EnvelopeState, string> = {
	none: "transparent",
	unlimited: "color-mix(in oklab, var(--muted-foreground) 40%, transparent)",
	available: "var(--budget-available)",
	met: "var(--budget-met)",
	over: "var(--budget-over)",
	exceeded: "var(--budget-exceeded)",
};

/**
 * One bar per expense category, filling toward the category's monthly limit.
 * Blue while budget is left, green when it is met exactly, orange up to 10%
 * over and red beyond. Past the limit the bar is rescaled and a tick marks the
 * limit. Income categories are listed below with their totals.
 */
export function BudgetEnvelopes({
	categories,
	onSelect,
	forecast,
}: {
	categories: MonthlyAnalyticsCategory[];
	onSelect: (category: MonthlyAnalyticsCategory) => void;
	/** For a month in progress: where each category is heading. */
	forecast?: MonthForecast | null;
}) {
	const forecasts = new Map(
		(forecast?.categories ?? []).map((f) => [f.categoryId, f]),
	);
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
							<Envelope
								category={category}
								index={index}
								onSelect={onSelect}
								forecast={forecasts.get(category.id)}
							/>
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

/** Below this, nothing more is expected and no forecast is shown. */
const MIN_FORECAST_GAP = 1;

function Envelope({
	category,
	index,
	onSelect,
	forecast,
}: {
	category: MonthlyAnalyticsCategory;
	index: number;
	onSelect: (category: MonthlyAnalyticsCategory) => void;
	forecast?: CategoryForecast;
}) {
	const state = envelopeState(category);
	const isOver = state === "over" || state === "exceeded";
	const { spent, monthlyLimit } = category;
	const projected =
		forecast && forecast.projected - spent >= MIN_FORECAST_GAP
			? forecast.projected
			: null;
	const headingOver =
		projected !== null &&
		monthlyLimit > 0 &&
		!isOver &&
		projected > monthlyLimit;
	// Where the month-end estimate sits on the track, while under the limit.
	const projectedMark =
		projected !== null && monthlyLimit > 0 && !isOver
			? Math.min((projected / monthlyLimit) * 100, 100)
			: null;

	// Share of the track filled by the budget, and where the limit sits.
	const filled = isOver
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
				{isOver && (
					<>
						<span
							className="bar-pop absolute inset-y-0 right-0 rounded-r-full"
							style={{
								...motion,
								left: `calc(${filled}% + 2px)`,
								background: FILL_COLOR[state],
								transformOrigin: "left center",
							}}
						/>
						<span
							className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground"
							style={{ left: `${filled}%` }}
						/>
					</>
				)}
				{projectedMark !== null && (
					<span
						className="fade-in absolute inset-y-0 w-1 -translate-x-1/2 rounded-full border border-card"
						style={{
							...motion,
							left: `${projectedMark}%`,
							background: headingOver ? "var(--caution)" : "var(--foreground)",
							opacity: headingOver ? 1 : 0.35,
						}}
					/>
				)}
			</span>

			<span className="text-xs text-muted-foreground tabular-nums">
				{percent !== null ? `${percent} %` : ""}
			</span>
			<span
				className={cn(
					"text-right text-xs tabular-nums",
					state === "exceeded"
						? "font-medium text-expense"
						: isOver
							? "font-medium text-foreground"
							: "text-muted-foreground",
				)}
			>
				{isOver
					? m.envelope_over({ amount: formatCurrency(spent - monthlyLimit) })
					: state === "met"
						? m.envelope_full()
						: state === "unlimited" || state === "none"
							? m.envelope_no_limit()
							: m.envelope_left({
									amount: formatCurrency(monthlyLimit - spent),
								})}
			</span>
			{projected !== null && (
				<span className="col-span-2 -mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
					{headingOver && (
						<span
							aria-hidden="true"
							className="size-2 shrink-0 rounded-full bg-caution"
						/>
					)}
					<span className={cn(headingOver && "font-medium text-foreground")}>
						{headingOver
							? m.forecast_heading_over({
									amount: formatCurrency(projected),
									over: formatCurrency(projected - monthlyLimit),
								})
							: m.forecast_heading({ amount: formatCurrency(projected) })}
					</span>
				</span>
			)}
		</button>
	);
}
