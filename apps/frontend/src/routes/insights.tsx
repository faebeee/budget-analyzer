import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { type CSSProperties, useEffect } from "react";
import { z } from "zod";
import type { MonthlyAnalyticsResponse } from "#/api/analytics";
import { CategoryType } from "#/api/categories";
import type { MonthInsights } from "#/api/insights";
import { AnimatedNumber } from "#/components/animated-number";
import { Notice, Page, PeriodBody } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { PeriodStepper } from "#/components/period-stepper";
import { type RecapSlide, RecapStories } from "#/components/recap-stories";
import { Tile, TileHeader } from "#/components/tile";
import { useMonthlyAnalytics } from "#/hooks/use-analytics";
import { useMonthInsights } from "#/hooks/use-insights";
import { useAvailableMonths } from "#/hooks/use-transactions";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import {
	buildInsights,
	cadenceLabel,
	fixedMonthlyCost,
	formatShortDate,
	type Insight,
	insightKindLabel,
	setInsightDone,
	useDoneInsights,
} from "#/lib/insights";
import { currentMonth, formatMonthLabel } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
});

export const Route = createFileRoute("/insights")({
	component: InsightsPage,
	validateSearch: searchSchema,
});

function InsightsPage() {
	const { month: monthParam } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();

	useEffect(() => {
		if (!monthParam) {
			navigate({ to: "/insights", search: { month }, replace: true });
		}
	}, [monthParam, month, navigate]);

	const { data: months } = useAvailableMonths();
	const analytics = useMonthlyAnalytics(month);
	const insights = useMonthInsights(month);
	const monthOptions = months && months.length > 0 ? months : [month];

	return (
		<Page>
			<header className="rise-in flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-6">
				<div className="min-w-0">
					<p className="mb-1.5 text-sm text-muted-foreground">
						{formatMonthLabel(month)}
					</p>
					<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
						{m.insights_title()}
					</h1>
				</div>
				<PeriodStepper
					value={month}
					options={monthOptions}
					format={formatMonthLabel}
					onChange={(value) =>
						navigate({ to: "/insights", search: { month: value } })
					}
					label={m.analytics_month()}
				/>
			</header>

			<PeriodBody key={month}>
				{analytics.isLoading || insights.isLoading ? (
					<PageSkeleton />
				) : analytics.isError ||
					insights.isError ||
					!analytics.data ||
					!insights.data ? (
					<Notice tone="error">{m.analytics_error()}</Notice>
				) : (
					<InsightTiles
						month={month}
						analytics={analytics.data}
						insights={insights.data}
					/>
				)}
			</PeriodBody>
		</Page>
	);
}

function recapSlides(
	analytics: MonthlyAnalyticsResponse,
	insights: MonthInsights,
	items: Insight[],
): RecapSlide[] {
	const { totals } = analytics;
	const slides: RecapSlide[] = [];
	const expenses = analytics.categories
		.filter((c) => c.type === CategoryType.Expense && c.spent > 0)
		.sort((a, b) => b.spent - a.spent);

	if (totals.income > 0) {
		const kept = (totals.income - totals.expense) / totals.income;
		slides.push({
			kicker: m.recap_kept_kicker(),
			headline:
				kept >= 0
					? m.recap_kept_headline({ percent: Math.round(kept * 100) })
					: m.recap_overspent_headline({
							amount: formatCurrencyRounded(-totals.net),
						}),
			body: m.recap_kept_body({
				income: formatCurrencyRounded(totals.income),
				expense: formatCurrencyRounded(totals.expense),
			}),
			tone: kept >= 0 ? "primary" : "expense",
		});
	}

	const top = expenses[0];
	if (top && totals.expense > 0) {
		slides.push({
			kicker: m.recap_top_kicker(),
			headline: top.name,
			body: m.recap_top_body({
				amount: formatCurrencyRounded(top.spent),
				percent: Math.round((top.spent / totals.expense) * 100),
			}),
			tone: "light",
		});
	}

	const daily = insights.daily
		.slice(0, insights.referenceDay)
		.map((d) => d.expense);
	if (daily.length > 0) {
		const busiest = daily.indexOf(Math.max(...daily));
		const quiet = daily.filter((v) => v === 0).length;
		slides.push({
			kicker: m.recap_days_kicker(),
			headline: String(quiet),
			body: m.recap_days_body({
				day: busiest + 1,
				amount: formatCurrencyRounded(daily[busiest]),
			}),
			tone: "dark",
		});
	}

	const saving = items.reduce((s, i) => s + (i.yearlySaving ?? 0), 0);
	if (saving > 0) {
		slides.push({
			kicker: m.recap_saving_kicker(),
			headline: formatCurrencyRounded(saving),
			body: m.recap_saving_body({ count: items.length }),
			tone: "expense",
		});
	}

	return slides;
}

function InsightTiles({
	month,
	analytics,
	insights,
}: {
	month: string;
	analytics: MonthlyAnalyticsResponse;
	insights: MonthInsights;
}) {
	const done = useDoneInsights();
	const items = buildInsights(insights);
	const open = items.filter((i) => !done.has(i.id));
	const potential = open.reduce((s, i) => s + (i.yearlySaving ?? 0), 0);
	const slides = recapSlides(analytics, insights, items);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-4">
				<div
					className="rise-in min-w-0 flex-[3_1_32rem]"
					style={{ "--i": 0 } as CSSProperties}
				>
					{slides.length > 0 ? (
						<RecapStories slides={slides} />
					) : (
						<Notice>{m.recap_empty()}</Notice>
					)}
				</div>
				<Tile
					index={1}
					labelledBy="potential-heading"
					className="flex flex-[2_1_20rem] flex-col gap-2"
				>
					<h2
						id="potential-heading"
						className="text-[0.9375rem] font-medium text-muted-foreground"
					>
						{m.insights_potential()}
					</h2>
					<AnimatedNumber
						value={potential}
						format={formatCurrencyRounded}
						className="font-figures block text-[clamp(2.75rem,5vw,4rem)] leading-none font-semibold tracking-[-0.05em] text-primary"
					/>
					<p className="text-sm text-muted-foreground">
						{m.insights_potential_hint({ count: open.length })}
					</p>
					<FixedVsFlexible analytics={analytics} insights={insights} />
				</Tile>
			</div>

			<section
				aria-labelledby="actions-heading"
				className="flex flex-col gap-3"
			>
				<h2
					id="actions-heading"
					className="rise-in font-display px-1 text-xl font-bold tracking-[-0.02em]"
					style={{ "--i": 2 } as CSSProperties}
				>
					{m.insights_actions_title()}
				</h2>
				{items.length === 0 ? (
					<Notice>{m.insights_actions_empty()}</Notice>
				) : (
					<ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
						{items.map((item, index) => (
							<InsightCard
								key={item.id}
								insight={item}
								done={done.has(item.id)}
								month={month}
								index={index + 3}
							/>
						))}
					</ul>
				)}
			</section>

			<RecurringTable insights={insights} index={items.length + 3} />
		</div>
	);
}

function FixedVsFlexible({
	analytics,
	insights,
}: {
	analytics: MonthlyAnalyticsResponse;
	insights: MonthInsights;
}) {
	const total = analytics.totals.expense;
	if (total <= 0) return null;
	const fixed = Math.min(fixedMonthlyCost(insights), total);
	const flexible = total - fixed;
	const fixedShare = fixed / total;

	return (
		<div className="mt-auto flex flex-col gap-2.5 border-t pt-4">
			<h3 className="text-sm font-medium">{m.insights_fixed_title()}</h3>
			<div
				role="img"
				aria-label={m.insights_fixed_label({
					fixed: formatCurrencyRounded(fixed),
					flexible: formatCurrencyRounded(flexible),
				})}
				className="flex h-3 gap-1 overflow-hidden rounded-full"
			>
				<span
					className="bar-grow rounded-full bg-chart-4"
					style={{ width: `${fixedShare * 100}%` }}
				/>
				<span className="bar-grow flex-1 rounded-full bg-primary" />
			</div>
			<div className="flex justify-between gap-4 text-xs text-muted-foreground">
				<span>
					{m.insights_fixed()}{" "}
					<strong className="font-figures text-foreground">
						{formatCurrencyRounded(fixed)}
					</strong>
				</span>
				<span>
					{m.insights_flexible()}{" "}
					<strong className="font-figures text-foreground">
						{formatCurrencyRounded(flexible)}
					</strong>
				</span>
			</div>
		</div>
	);
}

function InsightCard({
	insight,
	done,
	month,
	index,
}: {
	insight: Insight;
	done: boolean;
	month: string;
	index: number;
}) {
	const linkClass =
		"inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors hover:bg-muted";
	return (
		<li
			className={cn(
				"rise-in flex flex-col gap-3 rounded-[calc(var(--radius)*2.2)] border bg-card p-6 transition-opacity",
				done && "opacity-60",
			)}
			style={{ "--i": Math.min(index, 12) } as CSSProperties}
		>
			<div className="flex items-center justify-between gap-3">
				<span
					className={cn(
						"rounded-full px-3 py-1 text-xs font-bold tracking-[0.06em] uppercase",
						insight.kind === "spike" ||
							insight.kind === "duplicate" ||
							insight.kind === "forecast"
							? "bg-expense text-background"
							: "bg-secondary text-secondary-foreground",
					)}
				>
					{insightKindLabel(insight.kind)}
				</span>
				{(insight.yearlySaving ?? insight.onceAmount) !== null && (
					<span className="font-figures text-sm font-semibold text-primary">
						{insight.yearlySaving !== null
							? m.insights_per_year({
									amount: formatCurrencyRounded(insight.yearlySaving),
								})
							: formatCurrency(insight.onceAmount ?? 0)}
					</span>
				)}
			</div>
			<h3
				className={cn(
					"font-display text-lg leading-snug font-bold tracking-[-0.02em]",
					done && "line-through",
				)}
			>
				{insight.title}
			</h3>
			<p className="text-sm leading-relaxed text-muted-foreground">
				{insight.body}
			</p>
			<div className="mt-auto flex flex-wrap gap-2 pt-1">
				<button
					type="button"
					aria-pressed={done}
					onClick={() => setInsightDone(insight.id, !done)}
					className={cn(
						"inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors",
						done
							? "bg-primary text-primary-foreground"
							: "bg-foreground text-background hover:opacity-90",
					)}
				>
					{done && <Check className="size-4" strokeWidth={3} />}
					{done ? m.insights_done() : m.insights_mark_done()}
				</button>
				{insight.link.to === "/category/$categoryId" ? (
					<Link
						to="/category/$categoryId"
						params={{ categoryId: String(insight.link.categoryId) }}
						search={{ month }}
						className={linkClass}
					>
						{m.insights_see_category()}
					</Link>
				) : insight.link.to === "/transactions" ? (
					<Link to="/transactions" search={{ month }} className={linkClass}>
						{m.insights_see_transactions()}
					</Link>
				) : (
					<a href="#recurring" className={linkClass}>
						{m.insights_see_recurring()}
					</a>
				)}
			</div>
		</li>
	);
}

function RecurringTable({
	insights,
	index,
}: {
	insights: MonthInsights;
	index: number;
}) {
	const rows = insights.recurring;
	const total = rows
		.filter((r) => !r.overdue)
		.reduce((s, r) => s + r.yearlyCost, 0);

	return (
		<Tile
			index={Math.min(index, 12)}
			labelledBy="recurring"
			className="scroll-mt-6"
		>
			<TileHeader
				id="recurring"
				title={m.recurring_title()}
				aside={
					<span className="flex flex-wrap items-baseline gap-x-4">
						{m.recurring_total({ amount: formatCurrencyRounded(total) })}
						<Link
							to="/subscriptions"
							className="font-medium text-foreground underline-offset-4 hover:underline"
						>
							{m.recurring_open_subscriptions()}
						</Link>
					</span>
				}
				className="mb-3"
			/>
			{rows.length === 0 ? (
				<Notice>{m.recurring_empty()}</Notice>
			) : (
				<div className="overflow-x-auto">
					<table className="w-full min-w-[44rem] border-separate border-spacing-0 text-[0.9375rem]">
						<thead>
							<tr className="text-xs text-muted-foreground">
								<th
									scope="col"
									className="w-[32%] border-b py-2.5 text-left font-medium"
								>
									{m.recurring_name()}
								</th>
								<th
									scope="col"
									className="w-[14%] border-b py-2.5 text-left font-medium"
								>
									{m.recurring_cadence()}
								</th>
								<th
									scope="col"
									className="w-[16%] border-b py-2.5 text-left font-medium"
								>
									{m.recurring_next()}
								</th>
								<th
									scope="col"
									className="w-[18%] border-b py-2.5 text-right font-medium"
								>
									{m.transaction_amount()}
								</th>
								<th
									scope="col"
									className="w-[20%] border-b py-2.5 text-right font-medium"
								>
									{m.recurring_per_year()}
								</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => {
								const raised =
									row.previousAmount !== null &&
									row.lastAmount > row.previousAmount;
								return (
									<tr
										key={row.key}
										className={cn(row.overdue && "text-muted-foreground")}
									>
										<th
											scope="row"
											className="border-b py-3 text-left font-medium"
										>
											<span className="block truncate">{row.description}</span>
											<span className="block text-xs font-normal text-muted-foreground">
												{row.categoryName ?? m.transaction_no_category()} ·{" "}
												{m.recurring_seen({ count: row.occurrences })}
											</span>
										</th>
										<td className="border-b py-3">
											{cadenceLabel(row.cadence)}
										</td>
										<td className="border-b py-3">
											{row.overdue ? (
												<span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
													{m.recurring_stopped()}
												</span>
											) : (
												formatShortDate(row.nextDate)
											)}
										</td>
										<td className="font-figures border-b py-3 text-right font-semibold whitespace-nowrap">
											{raised && row.previousAmount !== null && (
												<s className="mr-2 font-normal text-muted-foreground">
													{formatCurrency(row.previousAmount)}
												</s>
											)}
											<span className={cn(raised && "text-expense")}>
												{formatCurrency(row.lastAmount)}
											</span>
										</td>
										<td className="font-figures border-b py-3 text-right whitespace-nowrap">
											{formatCurrencyRounded(row.yearlyCost)}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</Tile>
	);
}
