import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import type { Transaction } from "#/api/transactions";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
import { DeleteTransactionDialog } from "#/components/delete-transaction-dialog";
import { Notice, Page, PageHeader, PeriodBody } from "#/components/page";
import { PeriodStepper } from "#/components/period-stepper";
import { TransactionCategoryCell } from "#/components/transaction-category-cell";
import {
	TransactionFormDialog,
	type TransactionFormValues,
} from "#/components/transaction-form-dialog";
import { Button } from "#/components/ui/button";
import { Switch } from "#/components/ui/switch";
import {
	useAvailableMonths,
	useCreateTransaction,
	useDeleteTransaction,
	useTransactions,
	useUpdateTransaction,
} from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { formatCurrency } from "#/lib/format";
import { currentMonth, formatMonthLabel } from "#/lib/periods";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
	uncategorized: z.boolean().optional(),
});

export const Route = createFileRoute("/transactions")({
	component: TransactionsPage,
	validateSearch: searchSchema,
});

const dateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
});

function createColumns(
	openEditDialog: (transaction: Transaction) => void,
	setDeletingTransaction: (transaction: Transaction) => void,
): DataTableColumnDef<Transaction, unknown>[] {
	return [
		{
			accessorKey: "date",
			header: (ctx) => (
				<DataTableHead
					style={{
						width: ctx.column.getSize(),
					}}
				>
					{m.transaction_date()}
				</DataTableHead>
			),
			size: 130,
			cell: (info) => (
				<DataTableCell>
					{dateFormatter.format(new Date(info.getValue() as string))}
				</DataTableCell>
			),
		},
		{
			accessorKey: "description",
			header: () => (
				<DataTableHead>{m.transaction_description()}</DataTableHead>
			),
			cell: (info) => {
				const transaction = info.row.original;
				return (
					<DataTableCell>
						<span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
							<span>{info.getValue() as string}</span>
							{transaction.isYearly && (
								<span className="shrink-0 rounded-full bg-net/10 px-2 py-0.5 text-xs font-medium text-net">
									{m.transactions_yearly_badge()}
								</span>
							)}
						</span>
					</DataTableCell>
				);
			},
		},
		{
			accessorKey: "category",
			size: 190,
			header: (ctx) => (
				<DataTableHead
					style={{
						width: ctx.column.getSize(),
					}}
				>
					{m.transaction_category()}
				</DataTableHead>
			),
			cell: ({ row }) => (
				<DataTableCell>
					<TransactionCategoryCell transaction={row.original} />
				</DataTableCell>
			),
		},
		{
			accessorKey: "amount",
			size: 130,
			header: (ctx) => (
				<DataTableHead
					className="text-right"
					style={{ width: ctx.column.getSize() }}
				>
					{m.transaction_amount()}
				</DataTableHead>
			),
			cell: (info) => (
				<DataTableCell className="text-right font-medium whitespace-nowrap">
					{formatCurrency(info.getValue() as number)}
				</DataTableCell>
			),
		},
		{
			id: "actions",
			size: 96,
			header: (ctx) => (
				<DataTableHead
					style={{ width: ctx.column.getSize() }}
					className="text-right"
				>
					{m.category_actions()}
				</DataTableHead>
			),
			cell: ({ row }) => {
				const transaction = row.original as Transaction;
				return (
					<DataTableCell className="text-right whitespace-nowrap">
						<Button
							variant="ghost"
							size="icon"
							aria-label={m.transaction_edit()}
							onClick={() => openEditDialog(transaction)}
						>
							<Pencil className="size-4" />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							aria-label={m.category_delete()}
							onClick={() => setDeletingTransaction(transaction)}
						>
							<Trash2 className="size-4" />
						</Button>
					</DataTableCell>
				);
			},
		},
	];
}

function TransactionsPage() {
	const switchId = useId();
	const { month: monthParam, uncategorized } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();

	useEffect(() => {
		if (!monthParam) {
			navigate({
				to: "/transactions",
				search: { month },
				replace: true,
			});
		}
	}, [monthParam, month, navigate]);

	const { data: months } = useAvailableMonths();
	const { data: transactions, isLoading, isError } = useTransactions(month);

	const uncategorizedCount = useMemo(
		() =>
			(transactions ?? []).filter(
				(transaction) => transaction.category === null,
			).length,
		[transactions],
	);

	const filteredTransactions = useMemo(() => {
		if (!transactions) return [];
		if (!uncategorized) return transactions;
		return transactions.filter((transaction) => transaction.category === null);
	}, [transactions, uncategorized]);
	const createTransaction = useCreateTransaction();
	const updateTransaction = useUpdateTransaction();
	const deleteTransaction = useDeleteTransaction();

	const [formOpen, setFormOpen] = useState(false);
	const [editingTransaction, setEditingTransaction] =
		useState<Transaction | null>(null);
	const [deletingTransaction, setDeletingTransaction] =
		useState<Transaction | null>(null);

	const openCreateDialog = () => {
		setEditingTransaction(null);
		setFormOpen(true);
	};

	const openEditDialog = useCallback((transaction: Transaction) => {
		setEditingTransaction(transaction);
		setFormOpen(true);
	}, []);

	const columns = useMemo(
		() => createColumns(openEditDialog, setDeletingTransaction),
		[openEditDialog],
	);

	const table = useTable({
		features: dataTableFeatures,
		data: filteredTransactions,
		columns,
	});

	const setMonth = (value: string) => {
		navigate({
			to: "/transactions",
			search: { month: value, uncategorized },
		});
	};

	const setShowUncategorized = (checked: boolean) => {
		navigate({
			to: "/transactions",
			search: { month, uncategorized: checked },
		});
	};

	const emptyMessage = uncategorized
		? m.transactions_empty_uncategorized()
		: m.transactions_empty();

	const handleSubmit = async (values: TransactionFormValues) => {
		try {
			const input = {
				date: values.date,
				description: values.description,
				amount: values.amount,
				isYearly: values.isYearly,
				...(values.categoryId !== null
					? { categoryId: values.categoryId }
					: {}),
			};
			if (editingTransaction) {
				await updateTransaction.mutateAsync({
					id: editingTransaction.id,
					input,
				});
				toast.success(m.transaction_updated());
			} else {
				await createTransaction.mutateAsync(input);
				toast.success(m.transaction_created());
			}
			setFormOpen(false);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const handleDelete = async () => {
		if (!deletingTransaction) return;
		try {
			await deleteTransaction.mutateAsync(deletingTransaction.id);
			toast.success(m.transaction_deleted());
			setDeletingTransaction(null);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const isSubmitting =
		createTransaction.isPending || updateTransaction.isPending;

	const monthOptions = months && months.length > 0 ? months : [month];

	return (
		<Page>
			<PageHeader
				title={m.transactions_title()}
				description={m.transactions_subtitle()}
				actions={
					<>
						<PeriodStepper
							value={month}
							options={monthOptions}
							format={formatMonthLabel}
							onChange={setMonth}
							label={m.transactions_month()}
						/>
						<Button onClick={openCreateDialog} className="rounded-full">
							<Plus />
							{m.transactions_add()}
						</Button>
					</>
				}
			/>

			<div className="mb-4 flex items-center justify-between gap-4">
				<label
					htmlFor={switchId}
					className="flex cursor-pointer items-center gap-2.5 text-sm font-medium"
				>
					<Switch
						id={switchId}
						checked={uncategorized ?? false}
						onCheckedChange={setShowUncategorized}
					/>
					{m.transactions_show_uncategorized()}
					{uncategorizedCount > 0 && (
						<span className="rounded-full bg-expense/12 px-2 py-0.5 text-xs font-semibold text-expense tabular-nums">
							{uncategorizedCount}
						</span>
					)}
				</label>
			</div>

			<PeriodBody key={month}>
				{isLoading ? (
					<Notice>{m.transactions_loading()}</Notice>
				) : isError ? (
					<Notice tone="error">{m.transactions_error()}</Notice>
				) : table.getRowModel().rows.length > 0 ? (
					<div className="overflow-hidden rounded-2xl border bg-card">
						<DataTable
							table={table}
							className="min-w-[46rem]"
							rowClassName={(transaction) =>
								transaction.category === null
									? "bg-expense/[0.07] shadow-[inset_3px_0_0_var(--expense)] hover:bg-expense/[0.11]"
									: undefined
							}
						/>
					</div>
				) : (
					<Notice>{emptyMessage}</Notice>
				)}
			</PeriodBody>

			<TransactionFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				transaction={editingTransaction}
				onSubmit={handleSubmit}
				isSubmitting={isSubmitting}
			/>

			<DeleteTransactionDialog
				open={Boolean(deletingTransaction)}
				onOpenChange={(open) => {
					if (!open) setDeletingTransaction(null);
				}}
				transactionDescription={deletingTransaction?.description ?? ""}
				onConfirm={handleDelete}
				isDeleting={deleteTransaction.isPending}
			/>
		</Page>
	);
}
