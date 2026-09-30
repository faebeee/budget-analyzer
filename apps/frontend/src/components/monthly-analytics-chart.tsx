import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { MonthlyAnalyticsTotals } from "#/api/analytics";
import type { ChartConfig } from "#/components/ui/chart";
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "#/components/ui/chart";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

const chartConfig = {
	income: {
		label: m.category_type_income(),
		color: "#22c55e",
	},
	expense: {
		label: m.category_type_expense(),
		color: "#ef4444",
	},
	net: {
		label: m.analytics_net(),
		color: "var(--primary)",
	},
} satisfies ChartConfig;

interface MonthlyAnalyticsChartProps {
	totals: MonthlyAnalyticsTotals;
}

export function MonthlyAnalyticsChart({ totals }: MonthlyAnalyticsChartProps) {
	const data = [
		{
			name: m.category_type_income(),
			value: totals.income,
			fill: chartConfig.income.color,
		},
		{
			name: m.category_type_expense(),
			value: totals.expense,
			fill: chartConfig.expense.color,
		},
		{
			name: m.analytics_net(),
			value: totals.net,
			fill: chartConfig.net.color,
		},
	];

	return (
		<ChartContainer config={chartConfig} className="h-64 w-full">
			<BarChart data={data} margin={{ left: 8, right: 8 }}>
				<CartesianGrid vertical={false} />
				<XAxis
					dataKey="name"
					tickLine={false}
					axisLine={false}
					tickMargin={8}
				/>
				<YAxis type="number" hide />
				<ChartTooltip
					content={
						<ChartTooltipContent
							formatter={(value) => formatCurrency(value as number)}
						/>
					}
				/>
				<Bar dataKey="value" radius={4} />
			</BarChart>
		</ChartContainer>
	);
}
