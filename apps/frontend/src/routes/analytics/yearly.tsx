import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import {
	Area,
	AreaChart,
	CartesianGrid,
	Line,
	LineChart,
	ReferenceLine,
	XAxis,
	YAxis,
} from "recharts";
import { z } from "zod";
import { CategoryType } from "#/api/categories";
import { CategoriesStatsCard } from "#/components/categories-stats-card";
import {
	Notice,
	Page,
	PageHeader,
	PeriodBody,
	Section,
} from "#/components/page";
import { PeriodStepper } from "#/components/period-stepper";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "#/components/ui/chart";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "#/components/ui/table";
import { useYearlyAnalytics } from "#/hooks/use-analytics";
import { useAvailableYears } from "#/hooks/use-transactions";
import {
	categoryChartColor,
	financeColors,
	netTextClassName,
} from "#/lib/finance-colors";
import { formatCurrency } from "#/lib/format";
import { currentYear, formatShortMonth } from "#/lib/periods";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	year: z.string().optional(),
});

export const Route = createFileRoute("/analytics/yearly")({
	component: YearlyAnalyticsPage,
	validateSearch: searchSchema,
});

const chartConfig = {
	income: {
		label: m.category_type_income(),
		color: financeColors.income,
	},
	expense: {
		label: m.category_type_expense(),
		color: financeColors.expense,
	},
	net: {
		label: m.categories_stats_net(),
		color: financeColors.net,
	},
} satisfies ChartConfig;

function YearlyAnalyticsPage() {
	const { year: yearParam } = Route.useSearch();
	const navigate = useNavigate();
	const year = yearParam ?? currentYear();

	useEffect(() => {
		if (!yearParam) {
			navigate({
				to: "/analytics/yearly",
				search: { year },
				replace: true,
			});
		}
	}, [yearParam, year, navigate]);

	const { data: years } = useAvailableYears();
	const { data: analytics, isLoading, isError } = useYearlyAnalytics(year);

	const setYear = (value: string) => {
		navigate({
			to: "/analytics/yearly",
			search: { year: value },
		});
	};

	const yearOptions = years && years.length > 0 ? years : [year];

	const chartData =
		analytics?.months.map((entry) => ({
			...entry,
			monthLabel: formatShortMonth(entry.month),
		})) ?? [];

	const expenseCategories = useMemo(
		() =>
			(analytics?.categories ?? []).filter(
				(category) => category.type === CategoryType.Expense,
			),
		[analytics],
	);

	const monthLabels = useMemo(
		() =>
			(analytics?.months ?? []).map((entry) => formatShortMonth(entry.month)),
		[analytics],
	);

	return (
		<Page>
			<PageHeader
				title={m.analytics_yearly_title()}
				description={m.analytics_yearly_subtitle()}
				actions={
					<PeriodStepper
						value={year}
						options={yearOptions}
						format={(value) => value}
						onChange={setYear}
						label={m.analytics_year()}
					/>
				}
			/>

			<PeriodBody key={year}>
				{analytics && (
					<CategoriesStatsCard
						title={m.analytics_yearly_chart_title()}
						description={m.analytics_yearly_chart_subtitle()}
						income={analytics.totals.income}
						expense={analytics.totals.expense}
						net={analytics.totals.net}
					/>
				)}

				<Section title={m.analytics_yearly_trend_title()}>
					{isLoading ? (
						<Notice>{m.analytics_loading()}</Notice>
					) : isError ? (
						<Notice tone="error">{m.analytics_error()}</Notice>
					) : (
						<div className="rounded-2xl border bg-card p-5 pl-2">
							<ChartContainer
								config={chartConfig}
								className="aspect-[3/1] w-full"
							>
								<AreaChart data={chartData}>
									<defs>
										<linearGradient id="fillIncome" x1="0" y1="0" x2="0" y2="1">
											<stop
												offset="5%"
												stopColor="var(--color-income)"
												stopOpacity={0.28}
											/>
											<stop
												offset="95%"
												stopColor="var(--color-income)"
												stopOpacity={0}
											/>
										</linearGradient>
										<linearGradient
											id="fillExpense"
											x1="0"
											y1="0"
											x2="0"
											y2="1"
										>
											<stop
												offset="5%"
												stopColor="var(--color-expense)"
												stopOpacity={0.28}
											/>
											<stop
												offset="95%"
												stopColor="var(--color-expense)"
												stopOpacity={0}
											/>
										</linearGradient>
										<linearGradient id="fillNet" x1="0" y1="0" x2="0" y2="1">
											<stop
												offset="5%"
												stopColor="var(--color-net)"
												stopOpacity={0.28}
											/>
											<stop
												offset="95%"
												stopColor="var(--color-net)"
												stopOpacity={0}
											/>
										</linearGradient>
									</defs>
									<CartesianGrid vertical={false} />
									<XAxis
										dataKey="monthLabel"
										tickLine={false}
										axisLine={false}
									/>
									<YAxis tickLine={false} axisLine={false} />
									<ChartTooltip content={<ChartTooltipContent />} />
									<Area
										dataKey="income"
										type="monotone"
										stroke="var(--color-income)"
										fill="url(#fillIncome)"
										fillOpacity={1}
										strokeWidth={2}
									/>
									<Area
										dataKey="expense"
										type="monotone"
										stroke="var(--color-expense)"
										fill="url(#fillExpense)"
										fillOpacity={1}
										strokeWidth={2}
									/>
									<Area
										dataKey="net"
										type="monotone"
										stroke="var(--color-net)"
										fill="url(#fillNet)"
										fillOpacity={1}
										strokeWidth={2}
									/>
								</AreaChart>
							</ChartContainer>
						</div>
					)}
				</Section>

				<Section
					title={m.analytics_yearly_category_chart_title()}
					description={m.analytics_yearly_category_chart_subtitle()}
				>
					{isLoading ? (
						<Notice>{m.analytics_loading()}</Notice>
					) : isError ? (
						<Notice tone="error">{m.analytics_error()}</Notice>
					) : expenseCategories.length === 0 ? (
						<Notice>{m.analytics_yearly_category_chart_empty()}</Notice>
					) : (
						<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
							{expenseCategories.map((category, index) => {
								const color = categoryChartColor(index);
								const config = {
									spent: {
										label: category.name,
										color,
									},
								} satisfies ChartConfig;
								const data = monthLabels.map((monthLabel, monthIndex) => ({
									monthLabel,
									spent: category.spentByMonth[monthIndex] ?? 0,
								}));

								return (
									<Card
										key={category.id}
										className="gap-3 rounded-2xl py-5 shadow-none"
									>
										<CardHeader className="px-5">
											<CardTitle className="truncate">
												{category.name}
											</CardTitle>
											<CardDescription className="font-display text-lg font-semibold tracking-[-0.01em] text-foreground tabular-nums">
												{formatCurrency(
													category.spentByMonth.reduce(
														(sum, value) => sum + value,
														0,
													),
												)}
											</CardDescription>
										</CardHeader>
										<CardContent className="px-3">
											<ChartContainer
												config={config}
												className="aspect-[16/9] w-full"
											>
												<LineChart data={data}>
													<CartesianGrid vertical={false} />
													<XAxis
														dataKey="monthLabel"
														tickLine={false}
														axisLine={false}
													/>
													<YAxis tickLine={false} axisLine={false} />
													<ChartTooltip content={<ChartTooltipContent />} />
													{category.monthlyLimit > 0 && (
														<ReferenceLine
															y={category.monthlyLimit}
															stroke="var(--color-expense)"
															strokeDasharray="4 4"
															strokeWidth={1.5}
														/>
													)}
													<Line
														dataKey="spent"
														type="monotone"
														stroke="var(--color-spent)"
														strokeWidth={2}
														dot={false}
													/>
												</LineChart>
											</ChartContainer>
										</CardContent>
									</Card>
								);
							})}
						</div>
					)}
				</Section>

				{analytics && (
					<Section title={m.analytics_yearly_table_title()}>
						<div className="overflow-hidden rounded-2xl border bg-card">
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>{m.analytics_yearly_month_column()}</TableHead>
										<TableHead className="text-right">
											{m.category_type_income()}
										</TableHead>
										<TableHead className="text-right">
											{m.category_type_expense()}
										</TableHead>
										<TableHead className="text-right">
											{m.analytics_net()}
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{analytics.months.map((entry) => (
										<TableRow key={entry.month}>
											<TableCell className="font-medium">
												{formatShortMonth(entry.month)}
											</TableCell>
											<TableCell className="text-right text-income">
												{formatCurrency(entry.income)}
											</TableCell>
											<TableCell className="text-right text-expense">
												{formatCurrency(entry.expense)}
											</TableCell>
											<TableCell
												className={`text-right font-medium ${netTextClassName(entry.net)}`}
											>
												{formatCurrency(entry.net)}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						</div>
					</Section>
				)}
			</PeriodBody>
		</Page>
	);
}
