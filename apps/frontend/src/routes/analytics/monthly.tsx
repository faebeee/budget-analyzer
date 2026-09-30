import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { z } from "zod";
import type { MonthlyAnalyticsCategory } from "#/api/analytics";
import { CategoryType } from "#/api/categories";
import { CategoryTransactionsSheet } from "#/components/category-transactions-sheet";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
import { MonthlyAnalyticsChart } from "#/components/monthly-analytics-chart";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { useMonthlyAnalytics } from "#/hooks/use-analytics";
import { useAvailableMonths } from "#/hooks/use-transactions";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

function currentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

const searchSchema = z.object({
	month: z.string().optional(),
});

export const Route = createFileRoute("/analytics/monthly")({
	component: MonthlyAnalyticsPage,
	validateSearch: searchSchema,
});

function formatMonthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(year, monthNumber - 1, 1);
	return new Intl.DateTimeFormat(undefined, {
		month: "long",
		year: "numeric",
	}).format(date);
}

function rowClassName(category: MonthlyAnalyticsCategory): string {
	if (category.type === CategoryType.Income) {
		return "";
	}
	if (category.spent > category.monthlyLimit) {
		return "bg-red-50 dark:bg-red-950";
	}
	if (category.spent < category.monthlyLimit) {
		return "bg-green-50 dark:bg-green-950";
	}
	return "";
}

function spentClassName(category: MonthlyAnalyticsCategory): string {
	if (category.type === CategoryType.Income) {
		return "";
	}
	if (category.spent > category.monthlyLimit) {
		return "text-red-700 dark:text-red-400";
	}
	if (category.spent < category.monthlyLimit) {
		return "text-green-700 dark:text-green-400";
	}
	return "";
}

const columns: DataTableColumnDef<MonthlyAnalyticsCategory, unknown>[] = [
	{
		accessorKey: "name",
		header: () => <DataTableHead>{m.analytics_category_name()}</DataTableHead>,
		cell: (info) => {
			const category = info.row.original;
			return (
				<DataTableCell className={`font-medium ${rowClassName(category)}`}>
					{info.getValue() as string}
				</DataTableCell>
			);
		},
	},
	{
		accessorKey: "type",
		header: () => <DataTableHead>{m.analytics_category_type()}</DataTableHead>,
		cell: (info) => {
			const category = info.row.original;
			return (
				<DataTableCell className={rowClassName(category)}>
					{info.getValue() === CategoryType.Income
						? m.category_type_income()
						: m.category_type_expense()}
				</DataTableCell>
			);
		},
	},
	{
		accessorKey: "monthlyLimit",
		header: () => (
			<DataTableHead className="text-right">
				{m.analytics_monthly_limit()}
			</DataTableHead>
		),
		cell: (info) => {
			const category = info.row.original;
			return (
				<DataTableCell className={`text-right ${rowClassName(category)}`}>
					{formatCurrency(info.getValue() as number)}
				</DataTableCell>
			);
		},
	},
	{
		accessorKey: "spent",
		header: () => (
			<DataTableHead className="text-right">
				{m.analytics_spent()}
			</DataTableHead>
		),
		cell: (info) => {
			const category = info.row.original;
			return (
				<DataTableCell
					className={`text-right font-medium ${rowClassName(category)} ${spentClassName(category)}`}
				>
					{formatCurrency(info.getValue() as number)}
				</DataTableCell>
			);
		},
	},
];

function MonthlyAnalyticsPage() {
	const { month: monthParam } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();
	const [selectedCategory, setSelectedCategory] =
		useState<MonthlyAnalyticsCategory | null>(null);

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
	const { data: analytics, isLoading, isError } = useMonthlyAnalytics(month);

	const table = useTable({
		features: dataTableFeatures,
		data: analytics?.categories ?? [],
		columns,
	});

	const handleRowClick = (category: MonthlyAnalyticsCategory) => {
		setSelectedCategory(category);
	};

	const setMonth = (value: string) => {
		navigate({
			to: "/analytics/monthly",
			search: { month: value },
		});
	};

	const monthOptions = months && months.length > 0 ? months : [month];

	return (
		<div className="w-full p-8">
			<div>
				<h1 className="text-2xl font-semibold">{m.analytics_title()}</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{m.analytics_subtitle()}
				</p>
			</div>

			<div className="mt-6 flex items-center gap-4">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">{m.analytics_month()}</span>
					<Select value={month} onValueChange={setMonth}>
						<SelectTrigger className="w-56">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{monthOptions.map((value) => (
								<SelectItem key={value} value={value}>
									{formatMonthLabel(value)}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			</div>

			{analytics && (
				<Card className="mt-8">
					<CardHeader>
						<CardTitle>{m.analytics_chart_title()}</CardTitle>
						<CardDescription>{m.analytics_chart_subtitle()}</CardDescription>
					</CardHeader>
					<CardContent>
						<MonthlyAnalyticsChart totals={analytics.totals} />
					</CardContent>
				</Card>
			)}

			<div className="mt-8 w-full rounded-md border">
				{isLoading ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.analytics_loading()}
					</p>
				) : isError ? (
					<p className="p-6 text-center text-destructive">
						{m.analytics_error()}
					</p>
				) : table.getRowModel().rows.length > 0 ? (
					<DataTable table={table} onRowClick={handleRowClick} />
				) : (
					<p className="p-6 text-center text-muted-foreground">
						{m.analytics_empty()}
					</p>
				)}
			</div>

			<CategoryTransactionsSheet
				month={month}
				category={selectedCategory}
				onClose={() => setSelectedCategory(null)}
			/>
		</div>
	);
}
