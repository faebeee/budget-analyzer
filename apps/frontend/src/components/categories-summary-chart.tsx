import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { type Category, CategoryType } from "#/api/categories";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "#/components/ui/chart";
import { m } from "#/paraglide/messages";

const chartConfig = {
	total: {
		label: m.category_monthly_limit(),
		color: "var(--primary)",
	},
} satisfies ChartConfig;

interface CategoriesSummaryChartProps {
	categories: Category[];
}

export function CategoriesSummaryChart({
	categories,
}: CategoriesSummaryChartProps) {
	const totals = categories.reduce(
		(acc, category) => {
			const amount = Math.abs(category.monthlyLimit);
			if (category.type === CategoryType.Income) {
				acc.income += amount;
			} else {
				acc.expense += amount;
			}
			return acc;
		},
		{ expense: 0, income: 0 },
	);

	const data = [
		{ name: m.category_type_expense(), total: totals.expense },
		{ name: m.category_type_income(), total: totals.income },
	];

	return (
		<ChartContainer config={chartConfig} className="h-64 w-full">
			<BarChart data={data} layout="vertical" margin={{ left: 8 }}>
				<CartesianGrid horizontal={false} />
				<XAxis type="number" hide />
				<YAxis
					type="category"
					dataKey="name"
					tickLine={false}
					axisLine={false}
					width={80}
				/>
				<ChartTooltip content={<ChartTooltipContent />} />
				<Bar dataKey="total" fill="var(--color-total)" radius={4} />
			</BarChart>
		</ChartContainer>
	);
}
