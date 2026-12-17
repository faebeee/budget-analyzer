import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { type CSSProperties, useEffect, useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import type { Transaction } from "#/api/transactions";
import { AnimatedNumber } from "#/components/animated-number";
import { DeleteTransactionDialog } from "#/components/delete-transaction-dialog";
import { Notice, Page, PeriodBody } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { PeriodStepper } from "#/components/period-stepper";
import { SortDeck } from "#/components/sort-deck";
import { Tile, TileHeader } from "#/components/tile";
import { TransactionCategoryCell } from "#/components/transaction-category-cell";
import {
	TransactionFormDialog,
	type TransactionFormValues,
} from "#/components/transaction-form-dialog";
import { Button } from "#/components/ui/button";
import {
	useAvailableMonths,
	useCreateTransaction,
	useDeleteTransaction,
	useTransactions,
	useUpdateTransaction,
} from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import { currentMonth, formatMonthLabel } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
	uncategorized: z.boolean().optional(),
	/** Open the "new transaction" form (⌘N from anywhere). */
	new: z.boolean().optional(),
});

export const Route = createFileRoute("/transactions")({
	component: TransactionsPage,
	validateSearch: searchSchema,
});

const dayFormatter = new Intl.DateTimeFormat(undefined, {
	weekday: "long",
	day: "numeric",
	month: "short",
});

function dayOf(transaction: Transaction): string {
	return transaction.date.slice(0, 10);
}

function dayLabel(day: string): string {
	const [y, mo, d] = day.split("-").map(Number);
	return dayFormatter.format(new Date(y, mo - 1, d));
}

function matches(transaction: Transaction, query: string): boolean {
	if (!query) return true;
	const needle = query.toLowerCase();
	return (
		transaction.description.toLowerCase().includes(needle) ||
		(transaction.category?.name.toLowerCase().includes(needle) ?? false) ||
		Math.abs(transaction.amount).toFixed(2).includes(needle)
	);
}

function TransactionsPage() {
	const searchId = useId();
	const { month: monthParam, uncategorized, new: openNew } = Route.useSearch();
	const navigate = useNavigate();
	const month = monthParam ?? currentMonth();
	const [query, setQuery] = useState("");

	useEffect(() => {
		if (!monthParam) {
			navigate({ to: "/transactions", search: { month }, replace: true });
		}
	}, [monthParam, month, navigate]);

	const { data: months } = useAvailableMonths();
	const { data: transactions, isLoading, isError } = useTransactions(month);
	const createTransaction = useCreateTransaction();
	const updateTransaction = useUpdateTransaction();
	const deleteTransaction = useDeleteTransaction();

	const [formOpen, setFormOpen] = useState(false);
	const [editing, setEditing] = useState<Transaction | null>(null);
	const [deleting, setDeleting] = useState<Transaction | null>(null);

	useEffect(() => {
		if (!openNew) return;
		setEditing(null);
		setFormOpen(true);
		navigate({
			to: "/transactions",
			search: { month, uncategorized },
			replace: true,
		});
	}, [openNew, month, uncategorized, navigate]);

	const unsorted = useMemo(
		() => (transactions ?? []).filter((t) => t.category === null).reverse(),
		[transactions],
	);

	const visible = useMemo(
		() =>
			(transactions ?? []).filter(
				(t) => (!uncategorized || t.category === null) && matches(t, query),
			),
		[transactions, uncategorized, query],
	);

	const groups = useMemo(() => {
		const byDay = new Map<string, Transaction[]>();
		for (const t of visible) {
			const day = dayOf(t);
			byDay.set(day, [...(byDay.get(day) ?? []), t]);
		}
		return [...byDay.entries()].map(([day, items]) => ({
			day,
			items,
			out: items.reduce((s, t) => s + Math.min(t.amount, 0), 0),
		}));
	}, [visible]);
	const biggestDay = Math.max(...groups.map((g) => Math.abs(g.out)), 1);

	const setMonth = (value: string) =>
		navigate({ to: "/transactions", search: { month: value, uncategorized } });
	const setOnlyUncategorized = (value: boolean) =>
		navigate({
			to: "/transactions",
			search: { month, uncategorized: value || undefined },
		});

	const openCreate = () => {
		setEditing(null);
		setFormOpen(true);
	};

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
			if (editing) {
				await updateTransaction.mutateAsync({ id: editing.id, input });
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
		if (!deleting) return;
		try {
			await deleteTransaction.mutateAsync(deleting.id);
			toast.success(m.transaction_deleted());
			setDeleting(null);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const monthOptions = months && months.length > 0 ? months : [month];

	return (
		<Page>
			<header className="rise-in flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-6">
				<div className="min-w-0">
					<p className="mb-1.5 text-sm text-muted-foreground">
						{transactions
							? m.transactions_count({ count: transactions.length })
							: formatMonthLabel(month)}
					</p>
					<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
						{m.transactions_title()}
					</h1>
				</div>
				<div className="flex flex-wrap items-center gap-2.5">
					<PeriodStepper
						value={month}
						options={monthOptions}
						format={formatMonthLabel}
						onChange={setMonth}
						label={m.transactions_month()}
					/>
					<Button onClick={openCreate} className="min-h-11 rounded-full px-5">
						<Plus />
						{m.transactions_add()}
					</Button>
				</div>
			</header>

			<PeriodBody key={month}>
				{isLoading ? (
					<PageSkeleton variant="list" />
				) : isError || !transactions ? (
					<Notice tone="error">{m.transactions_error()}</Notice>
				) : (
					<div className="flex flex-col gap-4">
						<div className="flex flex-wrap gap-4">
							<Tile
								index={0}
								labelledBy="sort-heading"
								className="flex flex-[3_1_30rem] flex-col gap-4"
							>
								<TileHeader
									id="sort-heading"
									title={m.sort_title()}
									aside={m.sort_waiting({ count: unsorted.length })}
								/>
								<div className="flex-1">
									<SortDeck transactions={unsorted} />
								</div>
							</Tile>
							<MonthSummary
								transactions={transactions}
								month={month}
								index={1}
							/>
						</div>

						<div
							className="rise-in flex flex-wrap items-center gap-2"
							style={{ "--i": 2 } as CSSProperties}
						>
							<label htmlFor={searchId} className="sr-only">
								{m.transactions_search()}
							</label>
							<div className="flex min-h-12 flex-[1_1_18rem] items-center gap-2.5 rounded-full border bg-card px-4 focus-within:ring-2 focus-within:ring-ring">
								<Search
									className="size-4 text-muted-foreground"
									aria-hidden="true"
								/>
								<input
									id={searchId}
									type="search"
									value={query}
									onChange={(event) => setQuery(event.target.value)}
									placeholder={m.transactions_search_placeholder()}
									className="min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground"
								/>
							</div>
							<button
								type="button"
								aria-pressed={uncategorized ?? false}
								onClick={() => setOnlyUncategorized(!uncategorized)}
								className={cn(
									"inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors",
									uncategorized
										? "bg-foreground text-background"
										: "border border-dashed text-muted-foreground hover:text-foreground",
								)}
							>
								{m.transactions_show_uncategorized()}
								{unsorted.length > 0 && (
									<span className="font-figures rounded-full bg-expense px-2 py-0.5 text-xs font-bold text-background">
										{unsorted.length}
									</span>
								)}
								{uncategorized && <X className="size-4" aria-hidden="true" />}
							</button>
							{query.trim() && (
								<Link
									to="/search"
									search={{ q: query.trim() }}
									className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
								>
									<Search className="size-4" aria-hidden="true" />
									{m.transactions_search_all_months()}
								</Link>
							)}
						</div>

						{groups.length === 0 ? (
							<Notice>
								{query
									? m.transactions_no_match()
									: uncategorized
										? m.transactions_empty_uncategorized()
										: m.transactions_empty()}
							</Notice>
						) : (
							groups.map((group, index) => (
								<DayGroup
									key={group.day}
									day={group.day}
									items={group.items}
									out={group.out}
									share={Math.abs(group.out) / biggestDay}
									index={index + 3}
									onEdit={(t) => {
										setEditing(t);
										setFormOpen(true);
									}}
									onDelete={setDeleting}
								/>
							))
						)}
					</div>
				)}
			</PeriodBody>

			<TransactionFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				transaction={editing}
				onSubmit={handleSubmit}
				isSubmitting={
					createTransaction.isPending || updateTransaction.isPending
				}
			/>
			<DeleteTransactionDialog
				open={Boolean(deleting)}
				onOpenChange={(open) => {
					if (!open) setDeleting(null);
				}}
				transactionDescription={deleting?.description ?? ""}
				onConfirm={handleDelete}
				isDeleting={deleteTransaction.isPending}
			/>
		</Page>
	);
}

function MonthSummary({
	transactions,
	month,
	index,
}: {
	transactions: Transaction[];
	month: string;
	index: number;
}) {
	const [year, monthNumber] = month.split("-").map(Number);
	const days = new Date(year, monthNumber, 0).getDate();
	const daily = Array.from({ length: days }, () => 0);
	let out = 0;
	let inflow = 0;
	for (const t of transactions) {
		if (t.amount < 0) {
			out += -t.amount;
			daily[Number(t.date.slice(8, 10)) - 1] += -t.amount;
		} else {
			inflow += t.amount;
		}
	}
	const max = Math.max(...daily, 1);
	let lastDay = daily.length;
	while (lastDay > 0 && daily[lastDay - 1] === 0) lastDay -= 1;
	const shown = daily.slice(0, Math.max(lastDay, 1));
	const busiest = daily.indexOf(Math.max(...daily));

	return (
		<Tile
			index={index}
			labelledBy="month-heading"
			className="flex flex-[2_1_20rem] flex-col gap-5"
		>
			<TileHeader id="month-heading" title={formatMonthLabel(month)} />
			<div className="flex flex-wrap gap-x-8 gap-y-3">
				<div>
					<p className="text-xs text-muted-foreground">
						{m.transactions_money_out()}
					</p>
					<AnimatedNumber
						value={out}
						format={formatCurrencyRounded}
						className="font-figures mt-1 block text-3xl font-semibold tracking-[-0.03em]"
					/>
				</div>
				<div>
					<p className="text-xs text-muted-foreground">
						{m.transactions_money_in()}
					</p>
					<AnimatedNumber
						value={inflow}
						format={formatCurrencyRounded}
						className="font-figures mt-1 block text-3xl font-semibold tracking-[-0.03em] text-income"
					/>
				</div>
			</div>
			<div
				role="img"
				aria-label={m.transactions_daily_label({
					day: busiest + 1,
					amount: formatCurrency(daily[busiest] ?? 0),
				})}
				className="mt-auto flex h-28 items-end gap-1"
			>
				{shown.map((value, day) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: one bar per day of the month
						key={day}
						className="grow-up flex-1 rounded-[calc(var(--radius)*0.4)]"
						style={
							{
								"--i": day,
								height: `${Math.max((value / max) * 100, 4)}%`,
								background:
									day === busiest
										? "var(--primary)"
										: value / max > 0.5
											? "color-mix(in oklab, var(--primary) 60%, var(--track))"
											: "color-mix(in oklab, var(--primary) 25%, var(--track))",
							} as CSSProperties
						}
					/>
				))}
			</div>
			<p className="text-xs text-muted-foreground">
				{m.transactions_average_day({
					amount: formatCurrency(lastDay > 0 ? out / lastDay : 0),
				})}
			</p>
		</Tile>
	);
}

function DayGroup({
	day,
	items,
	out,
	share,
	index,
	onEdit,
	onDelete,
}: {
	day: string;
	items: Transaction[];
	out: number;
	share: number;
	index: number;
	onEdit: (transaction: Transaction) => void;
	onDelete: (transaction: Transaction) => void;
}) {
	const headingId = `day-${day}`;
	return (
		<section
			aria-labelledby={headingId}
			className="rise-in grid gap-x-6 gap-y-3 md:grid-cols-[minmax(9rem,11rem)_minmax(0,1fr)]"
			style={{ "--i": index } as CSSProperties}
		>
			<div className="flex flex-col gap-1.5 md:pt-4">
				<h2
					id={headingId}
					className="font-display text-lg leading-tight font-bold tracking-[-0.03em]"
				>
					{dayLabel(day)}
				</h2>
				{out < 0 && (
					<>
						<span className="font-figures text-[0.9375rem] font-semibold">
							{formatCurrency(out)}
						</span>
						<span className="block h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-track">
							<span
								className="bar-grow block h-full rounded-full bg-primary"
								style={
									{ "--i": index, width: `${share * 100}%` } as CSSProperties
								}
							/>
						</span>
					</>
				)}
			</div>
			<div className="overflow-x-auto rounded-[calc(var(--radius)*2.2)] border bg-card">
				<table className="w-full min-w-[40rem] border-separate border-spacing-0 text-[0.9375rem]">
					<thead>
						<tr className="text-xs text-muted-foreground">
							<th
								scope="col"
								className="w-[42%] border-b px-5 pt-3.5 pb-2.5 text-left font-medium"
							>
								{m.transaction_description()}
							</th>
							<th
								scope="col"
								className="w-[26%] border-b px-3 pt-3.5 pb-2.5 text-left font-medium"
							>
								{m.transaction_category()}
							</th>
							<th
								scope="col"
								className="w-[16%] border-b px-3 pt-3.5 pb-2.5 text-right font-medium"
							>
								{m.transaction_amount()}
							</th>
							<th
								scope="col"
								className="w-[16%] border-b px-5 pt-3.5 pb-2.5 text-right font-medium"
							>
								<span className="sr-only">{m.category_actions()}</span>
							</th>
						</tr>
					</thead>
					<tbody>
						{items.map((t, row) => {
							const last = row === items.length - 1;
							const cell = cn("px-3 py-3", !last && "border-b");
							return (
								<tr
									key={t.id}
									className={cn(
										"transition-colors hover:bg-muted/50",
										t.category === null && "bg-expense/[0.07]",
									)}
								>
									<td className={cn(cell, "px-5")}>
										<div className="flex items-center gap-3">
											<span
												aria-hidden="true"
												className={cn(
													"grid size-10 shrink-0 place-items-center rounded-[calc(var(--radius)*1.1)] font-bold",
													t.category === null
														? "border border-dashed border-expense text-expense"
														: t.amount < 0
															? "bg-secondary text-secondary-foreground"
															: "bg-primary text-primary-foreground",
												)}
											>
												{t.description.trim().charAt(0).toUpperCase()}
											</span>
											<div className="min-w-0">
												<p className="truncate font-medium">{t.description}</p>
												{t.isYearly && (
													<span className="mt-0.5 inline-block rounded-full bg-net/10 px-2 py-0.5 text-xs font-medium text-net">
														{m.transactions_yearly_badge()}
													</span>
												)}
											</div>
										</div>
									</td>
									<td className={cell}>
										<TransactionCategoryCell transaction={t} />
									</td>
									<td
										className={cn(
											cell,
											"font-figures text-right font-semibold whitespace-nowrap",
											t.amount > 0 && "text-income",
										)}
									>
										{formatCurrency(t.amount)}
									</td>
									<td className={cn(cell, "px-5 text-right whitespace-nowrap")}>
										<Button
											variant="ghost"
											size="icon"
											aria-label={m.transaction_edit()}
											onClick={() => onEdit(t)}
										>
											<Pencil className="size-4" />
										</Button>
										<Button
											variant="ghost"
											size="icon"
											aria-label={m.category_delete()}
											onClick={() => onDelete(t)}
										>
											<Trash2 className="size-4" />
										</Button>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}
