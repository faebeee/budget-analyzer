import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowDown, ArrowUp } from "lucide-react";
import { type CSSProperties, useEffect } from "react";
import { z } from "zod";
import type { MonthlyAnalyticsResponse } from "#/api/analytics";
import { CategoryType } from "#/api/categories";
import type { MonthInsights } from "#/api/insights";
import { AnimatedNumber } from "#/components/animated-number";
import { BudgetEnvelopes } from "#/components/budget-envelopes";
import { GoalsTile } from "#/components/overview/goals-tile";
import { MoneyFlow } from "#/components/overview/money-flow";
import { PaceChart } from "#/components/overview/pace-chart";
import { SavingsRing } from "#/components/overview/savings-ring";
import { SpendingCalendar } from "#/components/overview/spending-calendar";
import { Notice, Page, PeriodBody } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { PeriodStepper } from "#/components/period-stepper";
import { Tile, TileHeader } from "#/components/tile";
import { useMonthlyAnalytics } from "#/hooks/use-analytics";
import { useMonthInsights } from "#/hooks/use-insights";
import { useAvailableMonths } from "#/hooks/use-transactions";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import {
	buildInsights,
	insightKindLabel,
	upcomingPayments,
	useDoneInsights,
} from "#/lib/insights";
import { currentMonth, formatMonthLabel } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
});

export const Route = createFileRoute("/analytics/monthly")({
	component: OverviewPage,
	validateSearch: searchSchema,
});

function sum(values: number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

function OverviewPage() {
	const { month: monthParam } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();

	useEffect(() => {
		if (!monthParam) {
			navigate({
				to: "/analytics/monthly",
				search: { month },
				replace: true,
			});
		}
	}, [monthParam, month, navigate]);

	const { data: months } = useAvailableMonths();
	const analytics = useMonthlyAnalytics(month);
	const insights = useMonthInsights(month);

	const setMonth = (value: string) => {
		navigate({ to: "/analytics/monthly", search: { month: value } });
	};

	const monthOptions = months && months.length > 0 ? months : [month];
	const isLoading = analytics.isLoading || insights.isLoading;
	const isError = analytics.isError || insights.isError;

	return (
		<Page>
			<header className="rise-in flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-6">
				<div className="min-w-0">
					<p className="mb-1.5 text-sm text-muted-foreground">
						{formatMonthLabel(month)}
					</p>
					<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
						{m.overview_title()}
					</h1>
				</div>
				<PeriodStepper
					value={month}
					options={monthOptions}
					format={formatMonthLabel}
					onChange={setMonth}
					label={m.analytics_month()}
				/>
			</header>

			{/* Keyed by month so tiles, charts and bars animate in again. */}
			<PeriodBody key={month}>
				{isLoading ? (
					<PageSkeleton />
				) : isError || !analytics.data || !insights.data ? (
					<Notice tone="error">{m.analytics_error()}</Notice>
				) : (
					<OverviewTiles
						month={month}
						analytics={analytics.data}
						insights={insights.data}
					/>
				)}
			</PeriodBody>
		</Page>
	);
}

function OverviewTiles({
	month,
	analytics,
	insights,
}: {
	month: string;
	analytics: MonthlyAnalyticsResponse;
	insights: MonthInsights;
}) {
	const navigate = useNavigate();
	const { totals } = analytics;
	const refDay = insights.referenceDay;
	const isCurrent = refDay > 0 && refDay < insights.daysInMonth;

	const daily = insights.daily.map((day) => day.expense);
	const soFar = sum(daily.slice(0, refDay));
	const previousSameDay = sum(
		insights.previousDaily.slice(
			0,
			Math.min(refDay, insights.previousDaily.length),
		),
	);
	const change = previousSameDay > 0 ? soFar / previousSameDay - 1 : null;
	// The backend forecast adds bills still due and a blended day-to-day
	// pace; without one, day-to-day spending simply continues at its pace.
	const forecast = insights.forecast;
	const projected =
		forecast?.projected ??
		(isCurrent
			? totals.expense + (soFar / refDay) * (insights.daysInMonth - refDay)
			: totals.expense);
	const savingsShare =
		totals.income > 0 ? (totals.income - totals.expense) / totals.income : null;
	const averageDay = refDay > 0 ? soFar / refDay : 0;
	const lightThreshold = Math.max(1, Math.round(averageDay / 2));

	const expenses = analytics.categories.filter(
		(category) => category.type === CategoryType.Expense,
	);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-4">
				<Tile
					index={0}
					labelledBy="spent-heading"
					className="flex flex-[2_1_34rem] flex-col gap-2 p-7"
				>
					<div className="flex flex-wrap items-start justify-between gap-4">
						<div>
							<h2
								id="spent-heading"
								className="text-[0.9375rem] font-medium text-muted-foreground"
							>
								{isCurrent ? m.overview_spent_so_far() : m.overview_spent()}
							</h2>
							<AnimatedNumber
								value={totals.expense}
								format={formatCurrencyRounded}
								className="font-figures mt-1 block text-[clamp(3rem,6.5vw,5.5rem)] leading-none font-semibold tracking-[-0.05em]"
							/>
						</div>
						<div className="flex flex-col items-end gap-2">
							{change !== null && (
								<span
									className={cn(
										"inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold",
										change <= 0
											? "bg-primary text-primary-foreground"
											: "bg-expense text-background",
									)}
								>
									{change <= 0 ? (
										<ArrowDown className="size-3.5" strokeWidth={3} />
									) : (
										<ArrowUp className="size-3.5" strokeWidth={3} />
									)}
									{change <= 0
										? m.overview_under_last_month({
												percent: Math.round(Math.abs(change) * 100),
											})
										: m.overview_over_last_month({
												percent: Math.round(change * 100),
											})}
								</span>
							)}
							{isCurrent && (
								<span className="text-right text-sm text-muted-foreground">
									{m.overview_on_track_for()}{" "}
									<strong className="font-figures font-semibold text-foreground">
										{formatCurrencyRounded(projected)}
									</strong>
									{forecast && forecast.expectedBills > 0 && (
										<span className="block text-xs">
											{m.forecast_incl_bills({
												amount: formatCurrencyRounded(forecast.expectedBills),
											})}
										</span>
									)}
								</span>
							)}
						</div>
					</div>
					<div className="mt-3">
						<PaceChart
							daily={daily}
							previousDaily={insights.previousDaily}
							referenceDay={refDay}
						/>
					</div>
					<p className="text-xs text-muted-foreground">{m.pace_legend()}</p>
				</Tile>

				<div className="flex min-w-0 flex-[1_1_20rem] flex-col gap-4">
					<Tile
						index={1}
						labelledBy="savings-heading"
						className="flex flex-1 items-center gap-5"
					>
						{savingsShare !== null ? (
							<SavingsRing
								share={savingsShare}
								label={m.overview_savings_ring_label({
									percent: Math.round(savingsShare * 100),
								})}
							/>
						) : null}
						<div className="min-w-0">
							<h2
								id="savings-heading"
								className="font-display text-lg font-semibold tracking-[-0.02em]"
							>
								{m.overview_savings_rate()}
							</h2>
							<p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
								{savingsShare === null
									? m.overview_no_income()
									: savingsShare >= 0
										? m.summary_kept({
												percent: Math.round(savingsShare * 100),
											})
										: m.summary_overspent({
												percent: Math.round(-savingsShare * 100),
											})}
							</p>
						</div>
					</Tile>
					<ComingUp insights={insights} index={2} />
				</div>
			</div>

			<div className="flex flex-wrap gap-4">
				<Tile index={3} labelledBy="flow-heading" className="flex-[3_1_34rem]">
					<TileHeader
						id="flow-heading"
						title={m.flow_title()}
						aside={m.flow_subtitle()}
					/>
					<div className="mt-5">
						{totals.income > 0 || totals.expense > 0 ? (
							<MoneyFlow
								income={totals.income}
								expenses={expenses.map((category) => ({
									name: category.name,
									amount: category.spent,
								}))}
							/>
						) : (
							<Notice>{m.flow_empty()}</Notice>
						)}
					</div>
				</Tile>
				<Tile
					index={4}
					labelledBy="calendar-heading"
					className="flex flex-[2_1_20rem] flex-col gap-4"
				>
					<TileHeader
						id="calendar-heading"
						title={m.calendar_title()}
						aside={formatMonthLabel(month)}
					/>
					<SpendingCalendar
						month={month}
						daily={daily}
						referenceDay={refDay}
						lightThreshold={lightThreshold}
					/>
				</Tile>
			</div>

			<GoalsTile index={5} />

			<div className="flex flex-wrap items-start gap-4">
				<Tile index={6} labelledBy="where-heading" className="flex-[3_1_34rem]">
					<TileHeader
						id="where-heading"
						title={m.envelope_section_spending()}
						aside={m.overview_where_hint()}
						className="mb-3"
					/>
					{analytics.categories.length > 0 ? (
						<BudgetEnvelopes
							categories={analytics.categories}
							forecast={insights.forecast}
							onSelect={(category) =>
								navigate({
									to: "/category/$categoryId",
									params: { categoryId: String(category.id) },
									search: { month },
								})
							}
						/>
					) : (
						<Notice>{m.analytics_empty()}</Notice>
					)}
				</Tile>
				<ForYou insights={insights} month={month} index={7} />
			</div>
		</div>
	);
}

function ComingUp({
	insights,
	index,
}: {
	insights: MonthInsights;
	index: number;
}) {
	const upcoming = upcomingPayments(insights, new Date()).slice(0, 3);
	const dayFormat = new Intl.DateTimeFormat(undefined, { day: "numeric" });
	const monthFormat = new Intl.DateTimeFormat(undefined, { month: "short" });

	return (
		<Tile index={index} labelledBy="upcoming-heading" className="flex-1">
			<TileHeader
				id="upcoming-heading"
				title={m.upcoming_title()}
				aside={m.upcoming_window()}
				className="mb-4"
			/>
			{upcoming.length === 0 ? (
				<p className="text-sm text-muted-foreground">{m.upcoming_empty()}</p>
			) : (
				<ul className="flex flex-col gap-3">
					{upcoming.map((payment, position) => {
						const [y, mo, d] = payment.nextDate.split("-").map(Number);
						const date = new Date(y, mo - 1, d);
						return (
							<li key={payment.key} className="flex items-center gap-3">
								<span
									className={cn(
										"font-figures grid size-11 shrink-0 place-items-center rounded-[calc(var(--radius)*1.1)] text-center text-xs leading-tight font-bold uppercase",
										position === 0
											? "bg-expense text-background"
											: "bg-muted text-muted-foreground",
									)}
								>
									<span>
										{monthFormat.format(date)}
										<br />
										{dayFormat.format(date)}
									</span>
								</span>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium">{payment.description}</p>
									<p className="truncate text-xs text-muted-foreground">
										{payment.categoryName ?? m.transaction_no_category()}
									</p>
								</div>
								<span className="font-figures font-semibold whitespace-nowrap">
									{formatCurrency(payment.lastAmount)}
								</span>
							</li>
						);
					})}
				</ul>
			)}
		</Tile>
	);
}

function ForYou({
	insights,
	month,
	index,
}: {
	insights: MonthInsights;
	month: string;
	index: number;
}) {
	const done = useDoneInsights();
	const open = buildInsights(insights).filter(
		(insight) => !done.has(insight.id),
	);
	const top = open[0];

	return (
		<section
			aria-labelledby="for-you-heading"
			className="rise-in flex min-w-0 flex-[2_1_20rem] flex-col gap-3"
			style={{ "--i": index } as CSSProperties}
		>
			<div className="flex items-baseline justify-between gap-4 px-1">
				<h2
					id="for-you-heading"
					className="font-display text-lg font-semibold tracking-[-0.02em]"
				>
					{m.for_you_title()}
				</h2>
				<Link
					to="/insights"
					search={{ month }}
					className="text-sm font-medium text-primary hover:underline"
				>
					{m.for_you_all({ count: open.length })}
				</Link>
			</div>
			<div className="relative min-h-72">
				{open.length > 2 && (
					<div
						aria-hidden="true"
						className="absolute inset-x-6 top-6 bottom-0 translate-y-5 scale-[0.92] rounded-[calc(var(--radius)*2.2)] bg-muted"
					/>
				)}
				{open.length > 1 && (
					<div
						aria-hidden="true"
						className="absolute inset-x-3 top-3 bottom-0 translate-y-2.5 scale-[0.96] rounded-[calc(var(--radius)*2.2)] bg-secondary"
					/>
				)}
				{top ? (
					<article className="absolute inset-x-0 top-0 bottom-5 flex flex-col gap-2.5 rounded-[calc(var(--radius)*2.2)] bg-expense p-6 text-background">
						<span className="text-xs font-bold tracking-[0.08em] uppercase">
							{insightKindLabel(top.kind)} ·{" "}
							{m.for_you_position({ count: open.length })}
						</span>
						<p className="font-display text-2xl leading-tight font-bold tracking-[-0.03em]">
							{top.title}
						</p>
						<p className="text-[0.9375rem] leading-relaxed">{top.body}</p>
						<div className="mt-auto flex flex-wrap gap-2">
							<Link
								to="/insights"
								search={{ month }}
								className="inline-flex min-h-11 items-center rounded-full bg-background px-5 text-sm font-semibold text-foreground"
							>
								{m.for_you_open()}
							</Link>
						</div>
					</article>
				) : (
					<article className="absolute inset-x-0 top-0 bottom-5 flex flex-col justify-center gap-2 rounded-[calc(var(--radius)*2.2)] border border-dashed p-6 text-center">
						<p className="font-display text-xl font-bold tracking-[-0.02em]">
							{m.for_you_clear_title()}
						</p>
						<p className="text-sm text-muted-foreground">
							{m.for_you_clear_body()}
						</p>
					</article>
				)}
			</div>
		</section>
	);
}
