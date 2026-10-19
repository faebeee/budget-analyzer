import { useTable } from "@tanstack/react-table";
import { useMemo } from "react";
import type {
	MonthlyAnalyticsCategory,
	MonthlyYearlyContribution,
} from "#/api/analytics";
import type { Transaction } from "#/api/transactions";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "#/components/ui/sheet";
import { useTransactions } from "#/hooks/use-transactions";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

interface CategoryTransactionsSheetProps {
	month: string;
	category: MonthlyAnalyticsCategory | null;
	yearlyContributions: MonthlyYearlyContribution[];
	onClose: () => void;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
});

function formatMonthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(year, monthNumber - 1, 1);
	return new Intl.DateTimeFormat(undefined, {
		month: "long",
		year: "numeric",
	}).format(date);
}

const columns: DataTableColumnDef<Transaction, unknown>[] = [
	{
		accessorKey: "date",
		header: () => <DataTableHead>{m.transaction_date()}</DataTableHead>,
		size: 140,
		cell: (info) => (
			<DataTableCell>
				{dateFormatter.format(new Date(info.getValue() as string))}
			</DataTableCell>
		),
	},
	{
		accessorKey: "description",
		header: () => <DataTableHead>{m.transaction_description()}</DataTableHead>,
		cell: (info) => <DataTableCell>{info.getValue() as string}</DataTableCell>,
	},
	{
		accessorKey: "amount",
		header: () => (
			<DataTableHead className="text-right">
				{m.transaction_amount()}
			</DataTableHead>
		),
		size: 100,
		cell: (info) => (
			<DataTableCell className="text-right">
				{formatCurrency(info.getValue() as number)}
			</DataTableCell>
		),
	},
];

export function CategoryTransactionsSheet({
	month,
	category,
	yearlyContributions,
	onClose,
}: CategoryTransactionsSheetProps) {
	const { data: transactions, isLoading, isError } = useTransactions(month);

	const filteredTransactions = useMemo(() => {
		if (!transactions || !category) return [];
		return transactions.filter(
			(transaction) => transaction.category?.id === category.id,
		);
	}, [transactions, category]);

	const filteredYearlyContributions = useMemo(() => {
		if (!category) return [];
		return yearlyContributions.filter(
			(contribution) => contribution.categoryId === category.id,
		);
	}, [yearlyContributions, category]);

	const table = useTable({
		features: dataTableFeatures,
		data: filteredTransactions,
		columns,
	});

	const hasContent =
		filteredTransactions.length > 0 || filteredYearlyContributions.length > 0;

	return (
		<Sheet open={Boolean(category)} onOpenChange={(open) => !open && onClose()}>
			<SheetContent className="w-full sm:max-w-md">
				<SheetHeader>
					<SheetTitle>
						{category
							? m.analytics_sidebar_title({ category: category.name })
							: ""}
					</SheetTitle>
					<SheetDescription>
						{category
							? m.analytics_sidebar_subtitle({
									month: formatMonthLabel(month),
								})
							: ""}
					</SheetDescription>
				</SheetHeader>

				<div className="mt-6 flex-1 overflow-y-auto px-4 pb-4">
					{isLoading ? (
						<p className="text-center text-muted-foreground">
							{m.transactions_loading()}
						</p>
					) : isError ? (
						<p className="text-center text-destructive">
							{m.transactions_error()}
						</p>
					) : !hasContent ? (
						<p className="text-center text-muted-foreground">
							{category
								? m.analytics_sidebar_empty({
										category: category.name,
									})
								: ""}
						</p>
					) : (
						<div className="flex flex-col gap-4">
							{filteredTransactions.length > 0 && (
								<div className="rounded-md border">
									<DataTable table={table} />
								</div>
							)}
							{filteredYearlyContributions.length > 0 && (
								<div className="rounded-md border">
									<p className="border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
										{m.analytics_yearly_contributions_title()}
									</p>
									<ul className="divide-y">
										{filteredYearlyContributions.map((contribution) => (
											<li
												key={contribution.id}
												className="flex flex-col gap-1 px-3 py-2 text-sm"
											>
												<div className="flex items-center justify-between gap-2">
													<span className="font-medium">
														{contribution.description}
													</span>
													<span className="font-medium">
														{formatCurrency(contribution.proratedAmount)}
													</span>
												</div>
												<p className="text-xs text-muted-foreground">
													{m.analytics_yearly_contribution_description({
														amount: formatCurrency(
															contribution.originalAmount,
														),
														date: dateFormatter.format(
															new Date(contribution.originalDate),
														),
													})}
												</p>
											</li>
										))}
									</ul>
								</div>
							)}
						</div>
					)}
				</div>
			</SheetContent>
		</Sheet>
	);
}
