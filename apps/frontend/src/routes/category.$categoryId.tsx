import { useQueries, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { type CSSProperties, Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { type Category, CategoryType } from "#/api/categories";
import { type Transaction, transactionsApi } from "#/api/transactions";
import { AnimatedNumber } from "#/components/animated-number";
import { ClickableRow, RowButton } from "#/components/clickable-row";
import { EditTransactionDialog } from "#/components/edit-transaction-dialog";
import { Notice, Page, PeriodBody } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { Tile, TileHeader } from "#/components/tile";
import { Button } from "#/components/ui/button";
import { Slider } from "#/components/ui/slider";
import { useMonthlyAnalytics, useYearlyAnalytics } from "#/hooks/use-analytics";
import { useCategories, useUpdateCategory } from "#/hooks/use-categories";
import { transactionsQueryKey } from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import { formatShortDate } from "#/lib/insights";
import {
	currentMonth,
	formatMonthLabel,
	formatShortMonth,
} from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	month: z.string().optional(),
});

export const Route = createFileRoute("/category/$categoryId")({
	component: CategoryPage,
	validateSearch: searchSchema,
});

/** How many months the "usual" spending is averaged over. */
const USUAL_MONTHS = 3;
/** How many months of transactions feed the weekday pattern. */
const PATTERN_MONTHS = 3;

/** `month` shifted by `delta` months, as `YYYY-MM`. */
function shiftMonth(month: string, delta: number): string {
	const [year, monthNumber] = month.split("-").map(Number);
	const date = new Date(year, monthNumber - 1 + delta, 1);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Share of `month` that has passed, counting today as a full day. */
function monthElapsed(month: string): number {
	const [year, monthNumber] = month.split("-").map(Number);
	const days = new Date(year, monthNumber, 0).getDate();
	return Math.min(new Date().getDate() / days, 1);
}

/** Groups merchants the way the backend groups recurring payments. */
function merchantKey(description: string): string {
	return description
		.toLowerCase()
		.replace(/[^\p{L}]+/gu, " ")
		.split(" ")
		.filter((word) => word.length > 1)
		.join(" ");
}

function CategoryPage() {
	const { categoryId } = Route.useParams();
	const { month: monthParam } = Route.useSearch();
	const month = monthParam ?? currentMonth();
	const id = Number(categoryId);
	const year = Number(month.slice(0, 4));

	const categories = useCategories();
	const analytics = useMonthlyAnalytics(month);
	const thisYear = useYearlyAnalytics(String(year));
	const lastYear = useYearlyAnalytics(String(year - 1));
	const patternMonths = useMemo(
		() =>
			Array.from({ length: PATTERN_MONTHS }, (_, i) => shiftMonth(month, -i)),
		[month],
	);
	const transactions = useQueries({
		queries: patternMonths.map((value) => ({
			queryKey: transactionsQueryKey(value),
			queryFn: () => transactionsApi.list(value),
		})),
	});

	const category = categories.data?.find((c) => c.id === id);
	const isLoading =
		categories.isLoading ||
		analytics.isLoading ||
		thisYear.isLoading ||
		lastYear.isLoading ||
		transactions.some((query) => query.isLoading);
	const isError =
		categories.isError ||
		analytics.isError ||
		thisYear.isError ||
		lastYear.isError ||
		transactions.some((query) => query.isError);

	// The last 12 months up to the selected one.
	const history = useMemo(() => {
		const byMonth = new Map<string, number>();
		for (const data of [lastYear.data, thisYear.data]) {
			const row = data?.categories.find((c) => c.id === id);
			row?.spentByMonth.forEach((value, index) => {
				byMonth.set(
					`${data?.year}-${String(index + 1).padStart(2, "0")}`,
					value,
				);
			});
		}
		return Array.from({ length: 12 }, (_, i) => {
			const key = shiftMonth(month, i - 11);
			return { month: key, value: byMonth.get(key) ?? 0 };
		});
	}, [lastYear.data, thisYear.data, id, month]);

	const ofCategory = useMemo(
		() =>
			transactions
				.flatMap((query) => query.data ?? [])
				.filter((t) => t.category?.id === id),
		[transactions, id],
	);

	const others = (categories.data ?? []).filter(
		(c) => c.type === category?.type && c.id !== id,
	);

	return (
		<Page>
			<nav
				aria-label={m.category_switch()}
				className="rise-in flex flex-col gap-3.5 pb-6"
			>
				<p className="text-sm text-muted-foreground">
					<Link
						to="/categories"
						className="hover:text-foreground hover:underline"
					>
						{m.nav_categories()}
					</Link>{" "}
					/ {category?.name ?? "…"}
				</p>
				{others.length > 0 && category && (
					<ul className="flex flex-wrap gap-2">
						<li>
							<span
								aria-current="page"
								className="inline-flex min-h-10 items-center rounded-full bg-expense px-4 text-sm font-semibold text-background"
							>
								{category.name}
							</span>
						</li>
						{others.slice(0, 8).map((other) => (
							<li key={other.id}>
								<Link
									to="/category/$categoryId"
									params={{ categoryId: String(other.id) }}
									search={{ month }}
									className="inline-flex min-h-10 items-center rounded-full border bg-card px-4 text-sm text-muted-foreground transition-colors hover:text-foreground"
								>
									{other.name}
								</Link>
							</li>
						))}
					</ul>
				)}
			</nav>

			<PeriodBody key={`${id}-${month}`}>
				{isLoading ? (
					<PageSkeleton />
				) : isError ? (
					<Notice tone="error">{m.analytics_error()}</Notice>
				) : !category ? (
					<Notice>{m.category_not_found()}</Notice>
				) : (
					<CategoryTiles
						category={category}
						month={month}
						spent={
							analytics.data?.categories.find((c) => c.id === id)?.spent ?? 0
						}
						history={history}
						transactions={ofCategory}
						yearly={(analytics.data?.yearlyContributions ?? []).filter(
							(c) => c.categoryId === id,
						)}
					/>
				)}
			</PeriodBody>
		</Page>
	);
}

function CategoryTiles({
	category,
	month,
	spent,
	history,
	transactions,
	yearly,
}: {
	category: Category;
	month: string;
	spent: number;
	history: { month: string; value: number }[];
	transactions: Transaction[];
	yearly: { id: number; description: string; proratedAmount: number }[];
}) {
	const isExpense = category.type === CategoryType.Expense;
	const previous = history.slice(-1 - USUAL_MONTHS, -1);
	const usual =
		previous.length > 0
			? previous.reduce((s, p) => s + p.value, 0) / previous.length
			: 0;
	// A month in progress is compared with the usual spend by the same day.
	const elapsed = month === currentMonth() ? monthElapsed(month) : 1;
	const change = usual > 0 ? spent / (usual * elapsed) - 1 : null;
	const yearAverage = history.reduce((s, p) => s + p.value, 0) / history.length;
	const max = Math.max(
		...history.map((p) => p.value),
		category.monthlyLimit,
		1,
	);
	const thisMonth = transactions.filter((t) => t.date.startsWith(month));

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-4">
				<Tile
					index={0}
					labelledBy="category-heading"
					className="flex flex-[3_1_34rem] flex-col gap-5 p-7"
				>
					<div className="flex flex-wrap items-start justify-between gap-4">
						<div>
							<h1
								id="category-heading"
								className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]"
							>
								{category.name}
							</h1>
							{category.description && (
								<p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">
									{category.description}
								</p>
							)}
							<AnimatedNumber
								value={spent}
								format={formatCurrencyRounded}
								className="font-figures mt-2.5 block text-[clamp(2.75rem,6vw,4.5rem)] leading-none font-semibold tracking-[-0.05em]"
							/>
							<p className="mt-2 text-[0.9375rem] text-muted-foreground">
								{isExpense
									? m.category_spent_in({ month: formatMonthLabel(month) })
									: m.category_received_in({ month: formatMonthLabel(month) })}
							</p>
						</div>
						{change !== null && Math.abs(change) >= 0.05 && (
							<span
								className={cn(
									"inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold",
									change > 0 === isExpense
										? "bg-expense text-background"
										: "bg-primary text-primary-foreground",
								)}
							>
								{change > 0 ? (
									<ArrowUp className="size-3.5" strokeWidth={3} />
								) : (
									<ArrowDown className="size-3.5" strokeWidth={3} />
								)}
								{m.category_vs_usual({
									percent: Math.round(Math.abs(change) * 100),
								})}
							</span>
						)}
					</div>
					<MonthBars
						history={history}
						max={max}
						average={yearAverage}
						month={month}
					/>
				</Tile>
				{isExpense && <LimitTile category={category} usual={usual} index={1} />}
			</div>

			<div className="flex flex-wrap items-start gap-4">
				<Tile
					index={2}
					labelledBy="merchants-heading"
					className="flex-[3_1_32rem]"
				>
					<TileHeader
						id="merchants-heading"
						title={m.category_merchants_title()}
						className="mb-2"
					/>
					<Merchants transactions={thisMonth} />
					{yearly.length > 0 && (
						<div className="mt-5 border-t pt-4">
							<h3 className="mb-2 text-sm font-medium text-muted-foreground">
								{m.analytics_yearly_contributions_title()}
							</h3>
							<ul className="flex flex-col gap-1.5 text-sm">
								{yearly.map((item) => (
									<li key={item.id} className="flex justify-between gap-4">
										<span className="truncate">{item.description}</span>
										<span className="font-figures">
											{formatCurrency(Math.abs(item.proratedAmount))}
										</span>
									</li>
								))}
							</ul>
						</div>
					)}
				</Tile>
				<Tile
					index={3}
					labelledBy="weekday-heading"
					className="flex flex-[2_1_20rem] flex-col gap-3"
				>
					<TileHeader id="weekday-heading" title={m.category_weekday_title()} />
					<WeekdayPattern transactions={transactions} />
				</Tile>
			</div>
		</div>
	);
}

function MonthBars({
	history,
	max,
	average,
	month,
}: {
	history: { month: string; value: number }[];
	max: number;
	average: number;
	month: string;
}) {
	const scale = 200 / (max * 1.1);
	return (
		<div>
			<div
				role="img"
				aria-label={m.category_history_label({
					months: history
						.map(
							(p) =>
								`${formatShortMonth(p.month)} ${formatCurrencyRounded(p.value)}`,
						)
						.join(", "),
				})}
				className="relative flex h-56 items-end gap-[clamp(0.25rem,1.2vw,1rem)]"
			>
				{average > 0 && (
					<div
						className="fade-in absolute inset-x-0 border-t-2 border-dashed border-muted-foreground/60"
						style={{ bottom: `${average * scale}px` }}
					>
						<span className="font-figures absolute -top-5 left-0 text-xs text-muted-foreground">
							{m.category_average({ amount: formatCurrencyRounded(average) })}
						</span>
					</div>
				)}
				{history.map((point, index) => {
					const selected = point.month === month;
					return (
						<div
							key={point.month}
							className="grow-up flex-1 rounded-t-[calc(var(--radius)*0.9)]"
							style={
								{
									"--i": index,
									height: `${Math.max(point.value * scale, 3)}px`,
									background: selected
										? point.value > average
											? "var(--expense)"
											: "var(--primary)"
										: point.value > average
											? "var(--chart-4)"
											: "var(--chart-5)",
								} as CSSProperties
							}
						/>
					);
				})}
			</div>
			<div
				aria-hidden="true"
				className="mt-2 flex gap-[clamp(0.25rem,1.2vw,1rem)]"
			>
				{history.map((point) => (
					<span
						key={point.month}
						className={cn(
							"flex-1 text-center text-xs",
							point.month === month
								? "font-bold text-foreground"
								: "text-muted-foreground",
						)}
					>
						{formatShortMonth(point.month)}
					</span>
				))}
			</div>
		</div>
	);
}

/** Rounds a slider maximum up to a tidy number. */
function niceMax(value: number): number {
	const magnitude = 10 ** Math.floor(Math.log10(Math.max(value, 10)));
	return Math.ceil(value / magnitude) * magnitude;
}

function LimitTile({
	category,
	usual,
	index,
}: {
	category: Category;
	usual: number;
	index: number;
}) {
	const queryClient = useQueryClient();
	const updateCategory = useUpdateCategory();
	const max = niceMax(Math.max(usual * 2, category.monthlyLimit * 1.5, 100));
	const step = max >= 1000 ? 10 : 5;
	const [limit, setLimit] = useState(
		category.monthlyLimit > 0
			? category.monthlyLimit
			: Math.round(usual / step) * step,
	);
	const yearly = (usual - limit) * 12;

	const save = async () => {
		try {
			await updateCategory.mutateAsync({
				id: category.id,
				input: { monthlyLimit: limit },
			});
			await queryClient.invalidateQueries({ queryKey: ["analytics"] });
			toast.success(m.category_limit_saved({ amount: formatCurrency(limit) }));
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	return (
		<Tile
			index={index}
			labelledBy="limit-heading"
			className="flex flex-[2_1_20rem] flex-col gap-3 border-0 bg-primary p-7 text-primary-foreground"
		>
			<h2
				id="limit-heading"
				className="font-display text-lg font-bold tracking-[-0.02em]"
			>
				{m.category_limit_title()}
			</h2>
			<p className="text-sm leading-relaxed opacity-85">
				{m.category_limit_hint({ usual: formatCurrency(usual) })}
			</p>
			<p
				className="font-figures mt-2 text-[3.25rem] leading-none font-bold tracking-[-0.05em]"
				aria-live="polite"
			>
				{yearly > 0
					? `+${formatCurrencyRounded(yearly)}`
					: formatCurrencyRounded(0)}
			</p>
			<p className="text-[0.9375rem] font-medium">
				{yearly > 0 ? m.category_limit_kept() : m.category_limit_not_lower()}
			</p>
			<div className="mt-auto flex flex-col gap-3 pt-3">
				<div className="flex justify-between text-sm font-semibold">
					<span id="limit-label">{m.category_monthly_limit()}</span>
					<span className="font-figures">{formatCurrency(limit)}</span>
				</div>
				<Slider
					aria-labelledby="limit-label"
					min={0}
					max={max}
					step={step}
					value={[limit]}
					onValueChange={([value]) => setLimit(value)}
					className="[&_[data-slot=slider-range]]:bg-primary-foreground [&_[data-slot=slider-thumb]]:size-6 [&_[data-slot=slider-thumb]]:border-primary-foreground [&_[data-slot=slider-track]]:h-2 [&_[data-slot=slider-track]]:bg-primary-foreground/20"
				/>
				<div className="font-figures flex justify-between text-xs opacity-80">
					<span>{formatCurrencyRounded(0)}</span>
					<span>{formatCurrencyRounded(max)}</span>
				</div>
				<Button
					onClick={save}
					disabled={updateCategory.isPending || limit === category.monthlyLimit}
					className="min-h-12 rounded-full bg-primary-foreground text-primary hover:bg-primary-foreground/90"
				>
					{m.category_limit_save({ amount: formatCurrency(limit) })}
				</Button>
			</div>
		</Tile>
	);
}

function Merchants({ transactions }: { transactions: Transaction[] }) {
	const [editing, setEditing] = useState<Transaction | null>(null);
	const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
	const rows = useMemo(() => {
		const groups = new Map<
			string,
			{ key: string; name: string; items: Transaction[]; total: number }
		>();
		for (const t of transactions) {
			const key = merchantKey(t.description) || t.description;
			const group = groups.get(key) ?? {
				key,
				name: t.description,
				items: [],
				total: 0,
			};
			group.items.push(t);
			group.total += Math.abs(t.amount);
			groups.set(key, group);
		}
		return [...groups.values()].sort((a, b) => b.total - a.total).slice(0, 8);
	}, [transactions]);
	const total = rows.reduce((s, r) => s + r.total, 0);
	const visits = rows.reduce((s, r) => s + r.items.length, 0);

	const toggle = (key: string) =>
		setExpanded((current) => {
			const next = new Set(current);
			if (!next.delete(key)) next.add(key);
			return next;
		});

	if (rows.length === 0) {
		return <Notice>{m.category_merchants_empty()}</Notice>;
	}

	return (
		// Fixed columns, so long descriptions wrap instead of widening the table.
		<div className="@container">
			<table className="w-full table-fixed border-separate border-spacing-0 text-[0.9375rem]">
				<thead>
					<tr className="text-xs text-muted-foreground">
						<th scope="col" className="border-b py-2.5 text-left font-medium">
							{m.category_merchant()}
						</th>
						<th
							scope="col"
							className="w-16 border-b py-2.5 text-right font-medium"
						>
							{m.category_visits()}
						</th>
						<th
							scope="col"
							className="w-24 border-b @lg:w-[30%] py-2.5 pl-5 text-left font-medium"
						>
							{m.category_share()}
						</th>
						<th
							scope="col"
							className="w-32 border-b py-2.5 text-right font-medium"
						>
							{m.transaction_amount()}
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((row, index) => {
						// One visit opens its transaction, several unfold first.
						const single = row.items.length === 1 ? row.items[0] : null;
						const open = !single && expanded.has(row.key);
						const activate = () =>
							single ? setEditing(single) : toggle(row.key);
						return (
							<Fragment key={row.key}>
								<ClickableRow onActivate={activate}>
									<th
										scope="row"
										className="border-b py-3 text-left font-medium"
									>
										<span className="flex items-center gap-3">
											<span
												aria-hidden="true"
												className="hidden size-9 shrink-0 place-items-center rounded-[var(--radius)] bg-expense text-sm font-bold text-background @lg:grid"
											>
												{row.name.trim().charAt(0).toUpperCase()}
											</span>
											<RowButton
												className="min-w-0"
												aria-haspopup={single ? "dialog" : undefined}
												aria-expanded={single ? undefined : open}
												onClick={activate}
											>
												{row.name}
											</RowButton>
											{!single && (
												<ChevronDown
													aria-hidden="true"
													className={cn(
														"size-4 shrink-0 text-muted-foreground transition-transform",
														open && "rotate-180",
													)}
												/>
											)}
										</span>
									</th>
									<td className="font-figures border-b py-3 text-right text-muted-foreground">
										{row.items.length}
									</td>
									<td className="border-b py-3 pl-5">
										<span className="block h-2.5 overflow-hidden rounded-full bg-track">
											<span
												className="bar-grow block h-full rounded-full bg-expense"
												style={
													{
														"--i": index,
														width: `${(row.total / total) * 100}%`,
													} as CSSProperties
												}
											/>
										</span>
									</td>
									<td className="font-figures border-b py-3 text-right font-semibold">
										{formatCurrency(row.total)}
									</td>
								</ClickableRow>
								{open &&
									row.items.map((t) => (
										<ClickableRow
											key={t.id}
											onActivate={() => setEditing(t)}
											className="bg-muted/40 text-sm"
										>
											<td colSpan={3} className="border-b py-2.5 pr-5 pl-3">
												<span className="flex gap-3">
													<span className="w-14 shrink-0 text-muted-foreground">
														{formatShortDate(t.date)}
													</span>
													<RowButton
														className="min-w-0"
														aria-haspopup="dialog"
														onClick={() => setEditing(t)}
													>
														{t.description}
													</RowButton>
												</span>
											</td>
											<td className="font-figures border-b py-2.5 text-right">
												{formatCurrency(Math.abs(t.amount))}
											</td>
										</ClickableRow>
									))}
							</Fragment>
						);
					})}
				</tbody>
				<tfoot>
					<tr>
						<th scope="row" className="pt-3 text-left">
							{m.category_total()}
						</th>
						<td className="font-figures pt-3 text-right font-semibold">
							{visits}
						</td>
						<td className="pt-3" />
						<td className="font-figures pt-3 text-right font-bold">
							{formatCurrency(total)}
						</td>
					</tr>
				</tfoot>
			</table>
			<EditTransactionDialog
				transaction={editing}
				onClose={() => setEditing(null)}
			/>
		</div>
	);
}

function WeekdayPattern({ transactions }: { transactions: Transaction[] }) {
	const format = new Intl.DateTimeFormat(undefined, { weekday: "short" });
	const totals = Array.from({ length: 7 }, () => 0);
	for (const t of transactions) {
		const date = new Date(t.date);
		totals[(date.getDay() + 6) % 7] += Math.abs(t.amount);
	}
	const max = Math.max(...totals, 1);
	const busiest = totals.indexOf(Math.max(...totals));
	const all = totals.reduce((s, v) => s + v, 0);
	const weekdayShare =
		all > 0 ? totals.slice(0, 5).reduce((s, v) => s + v, 0) / all : 0;
	const names = Array.from({ length: 7 }, (_, i) =>
		format.format(new Date(2024, 0, 1 + i)),
	);

	if (all === 0) {
		return (
			<p className="text-sm text-muted-foreground">
				{m.category_weekday_empty()}
			</p>
		);
	}

	return (
		<>
			<p className="text-sm leading-relaxed text-muted-foreground">
				{m.category_weekday_summary({
					percent: Math.round(weekdayShare * 100),
					day: names[busiest],
					months: PATTERN_MONTHS,
				})}
			</p>
			<div
				role="img"
				aria-label={names
					.map((name, i) => `${name} ${formatCurrencyRounded(totals[i])}`)
					.join(", ")}
				className="mt-auto flex h-36 items-end gap-2.5"
			>
				{totals.map((value, index) => (
					<div
						key={names[index]}
						className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
					>
						<span
							className="grow-up block w-full rounded-[calc(var(--radius)*0.6)]"
							style={
								{
									"--i": index,
									height: `${Math.max((value / max) * 100, 4)}%`,
									background:
										index === busiest ? "var(--expense)" : "var(--chart-4)",
								} as CSSProperties
							}
						/>
						<span className="text-xs text-muted-foreground">
							{names[index]}
						</span>
					</div>
				))}
			</div>
		</>
	);
}
