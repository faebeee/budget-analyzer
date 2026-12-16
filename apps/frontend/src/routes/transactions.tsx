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
import { TransactionCategoryCell } from "#/components/transaction-category-cell";
import {
	TransactionFormDialog,
	type TransactionFormValues,
} from "#/components/transaction-form-dialog";
import { Button } from "#/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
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
import { m } from "#/paraglide/messages";

function currentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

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

function formatMonthLabel(month: string): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(year, monthNumber - 1, 1);
	return new Intl.DateTimeFormat(undefined, {
		month: "long",
		year: "numeric",
	}).format(date);
}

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
			size: 200,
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
					<DataTableCell className="flex items-center gap-2">
						<span>{info.getValue() as string}</span>
						{transaction.isYearly && (
							<span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
								{m.transactions_yearly_badge()}
							</span>
						)}
					</DataTableCell>
				);
			},
		},
		{
			accessorKey: "category",
			size: 200,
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
			size: 100,
			header: (ctx) => (
				<DataTableHead
					className="text-right"
					style={{ width: ctx.column.getSize() }}
				>
					{m.transaction_amount()}
				</DataTableHead>
			),
			cell: (info) => (
				<DataTableCell className="text-right">
					{formatCurrency(info.getValue() as number)}
				</DataTableCell>
			),
		},
		{
			id: "actions",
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
					<DataTableCell className="text-right">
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
		<div className="w-full p-8">
			<div className="flex items-start justify-between gap-4">
				<div>
					<h1 className="text-2xl font-semibold">{m.transactions_title()}</h1>
					<p className="mt-1 text-sm text-muted-foreground">
						{m.transactions_subtitle()}
					</p>
				</div>
				<Button onClick={openCreateDialog}>
					<Plus />
					{m.transactions_add()}
				</Button>
			</div>

			<div className="mt-6 flex items-center gap-4">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">{m.transactions_month()}</span>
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
				<label
					htmlFor={switchId}
					className="flex cursor-pointer items-center gap-2 text-sm font-medium"
				>
					<Switch
						id={switchId}
						checked={uncategorized ?? false}
						onCheckedChange={setShowUncategorized}
						aria-label={m.transactions_show_uncategorized()}
					/>
					{m.transactions_show_uncategorized()}
				</label>
			</div>

			<div className="mt-8 w-full rounded-md border">
				{isLoading ? (
					<p className="p-6 text-center text-muted-foreground">
						{m.transactions_loading()}
					</p>
				) : isError ? (
					<p className="p-6 text-center text-destructive">
						{m.transactions_error()}
					</p>
				) : table.getRowModel().rows.length > 0 ? (
					<DataTable
						table={table}
						rowClassName={(transaction) =>
							transaction.category === null
								? "bg-red-50 hover:bg-red-100/70 dark:bg-red-950/30 dark:hover:bg-red-950/50"
								: undefined
						}
					/>
				) : (
					<p className="p-6 text-center text-muted-foreground">
						{emptyMessage}
					</p>
				)}
			</div>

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
		</div>
	);
}
