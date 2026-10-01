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
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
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
import { m } from "#/paraglide/messages";

function currentYear(): string {
	return String(new Date().getFullYear());
}

const searchSchema = z.object({
	year: z.string().optional(),
});

export const Route = createFileRoute("/analytics/yearly")({
	component: YearlyAnalyticsPage,
	validateSearch: searchSchema,
});

function formatMonthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(year, monthNumber - 1, 1);
	return new Intl.DateTimeFormat(undefined, { month: "short" }).format(date);
}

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
			monthLabel: formatMonthLabel(entry.month),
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
			(analytics?.months ?? []).map((entry) => formatMonthLabel(entry.month)),
		[analytics],
	);

	return (
		<div className="w-full p-8">
			<div>
				<h1 className="text-2xl font-semibold">{m.analytics_yearly_title()}</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{m.analytics_yearly_subtitle()}
				</p>
			</div>

			<div className="mt-6 flex items-center gap-4">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">{m.analytics_year()}</span>
					<Select value={year} onValueChange={setYear}>
						<SelectTrigger className="w-56">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{yearOptions.map((value) => (
								<SelectItem key={value} value={value}>
									{value}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			{analytics && (
				<CategoriesStatsCard
					title={m.analytics_yearly_chart_title()}
					description={m.analytics_yearly_chart_subtitle()}
					income={analytics.totals.income}
					expense={analytics.totals.expense}
					net={analytics.totals.net}
				/>
			)}

			<div className="mt-8 w-full rounded-md border p-4">
				{isLoading ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.analytics_loading()}
					</p>
				) : isError ? (
					<p className="p-6 text-center text-destructive">
						{m.analytics_error()}
					</p>
				) : (
					<ChartContainer config={chartConfig} className="w-full">
						<AreaChart data={chartData}>
							<defs>
								<linearGradient id="fillIncome" x1="0" y1="0" x2="0" y2="1">
									<stop
										offset="5%"
										stopColor="var(--color-income)"
										stopOpacity={0.8}
									/>
									<stop
										offset="95%"
										stopColor="var(--color-income)"
										stopOpacity={0.05}
									/>
								</linearGradient>
								<linearGradient id="fillExpense" x1="0" y1="0" x2="0" y2="1">
									<stop
										offset="5%"
										stopColor="var(--color-expense)"
										stopOpacity={0.8}
									/>
									<stop
										offset="95%"
										stopColor="var(--color-expense)"
										stopOpacity={0.05}
									/>
								</linearGradient>
								<linearGradient id="fillNet" x1="0" y1="0" x2="0" y2="1">
									<stop
										offset="5%"
										stopColor="var(--color-net)"
										stopOpacity={0.8}
									/>
									<stop
										offset="95%"
										stopColor="var(--color-net)"
										stopOpacity={0.05}
									/>
								</linearGradient>
							</defs>
							<CartesianGrid vertical={false} />
							<XAxis dataKey="monthLabel" tickLine={false} axisLine={false} />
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
				)}
			</div>

			<div className="mt-8 w-full">
				<div>
					<h2 className="text-lg font-semibold">
						{m.analytics_yearly_category_chart_title()}
					</h2>
					<p className="mt-1 text-sm text-muted-foreground">
						{m.analytics_yearly_category_chart_subtitle()}
					</p>
				</div>

				{isLoading ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.analytics_loading()}
					</p>
				) : isError ? (
					<p className="p-6 text-center text-destructive">
						{m.analytics_error()}
					</p>
				) : expenseCategories.length === 0 ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.analytics_yearly_category_chart_empty()}
					</p>
				) : (
					<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
								<Card key={category.id}>
									<CardHeader>
										<CardTitle>{category.name}</CardTitle>
										<CardDescription>
											{formatCurrency(
												category.spentByMonth.reduce(
													(sum, value) => sum + value,
													0,
												),
											)}
										</CardDescription>
									</CardHeader>
									<CardContent>
										<ChartContainer config={config} className="w-full">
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
			</div>

			{analytics && (
				<div className="mt-8 w-full rounded-md border">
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
										{formatMonthLabel(entry.month)}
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
			)}
		</div>
	);
}
