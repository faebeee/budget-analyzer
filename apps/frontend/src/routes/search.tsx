import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Search, X } from "lucide-react";
import {
	type CSSProperties,
	useEffect,
	useEffectEvent,
	useId,
	useState,
} from "react";
import { z } from "zod";
import type { Transaction, TransactionSearch } from "#/api/transactions";
import { AnimatedNumber } from "#/components/animated-number";
import { ClickableRow, RowButton } from "#/components/clickable-row";
import { EditTransactionDialog } from "#/components/edit-transaction-dialog";
import { Notice, Page } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { Tile } from "#/components/tile";
import { TransactionCategoryCell } from "#/components/transaction-category-cell";
import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { Input } from "#/components/ui/input";
import { useCategories } from "#/hooks/use-categories";
import { useTransactionSearch } from "#/hooks/use-transactions";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import { formatShortDate } from "#/lib/insights";
import { formatMonthLabel } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	q: z.string().optional(),
	categories: z.array(z.number()).optional(),
	uncategorized: z.boolean().optional(),
	direction: z.enum(["out", "in"]).optional(),
	min: z.number().optional(),
	max: z.number().optional(),
	from: z.string().optional(),
	to: z.string().optional(),
});

type SearchParams = z.infer<typeof searchSchema>;

export const Route = createFileRoute("/search")({
	component: SearchPage,
	validateSearch: searchSchema,
});

const TYPING_DELAY_MS = 250;

function toFilter(params: SearchParams): TransactionSearch {
	return {
		text: params.q,
		categoryIds: params.categories,
		uncategorized: params.uncategorized,
		direction: params.direction,
		minAmount: params.min,
		maxAmount: params.max,
		from: params.from,
		to: params.to,
	};
}

function hasFilters(params: SearchParams): boolean {
	return Object.entries(params).some(
		([key, value]) =>
			key !== "q" &&
			value !== undefined &&
			!(Array.isArray(value) && value.length === 0),
	);
}

function parseAmount(value: string): number | undefined {
	const number = Number(value.replace(",", "."));
	return value.trim() !== "" && Number.isFinite(number) && number >= 0
		? number
		: undefined;
}

/** A value typed into a field, written to the URL once typing pauses. */
function useDebouncedParam(
	value: string,
	commit: (value: string) => void,
): [string, (value: string) => void] {
	const [draft, setDraft] = useState(value);
	const [synced, setSynced] = useState(value);
	// Back/forward changed the URL: show its value.
	if (value !== synced) {
		setSynced(value);
		setDraft(value);
	}
	const commitDraft = useEffectEvent((next: string) => commit(next));
	useEffect(() => {
		if (draft === value) return;
		const timer = window.setTimeout(() => commitDraft(draft), TYPING_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [draft, value]);
	return [draft, setDraft];
}

function SearchPage() {
	const params = Route.useSearch();
	const navigate = useNavigate();
	const searchId = useId();

	const update = (patch: Partial<SearchParams>) =>
		navigate({
			to: "/search",
			search: (prev: SearchParams) => {
				const next = { ...prev, ...patch };
				for (const key of Object.keys(next) as (keyof SearchParams)[]) {
					const value = next[key];
					if (
						value === undefined ||
						value === "" ||
						value === false ||
						(Array.isArray(value) && value.length === 0)
					) {
						delete next[key];
					}
				}
				return next;
			},
			replace: true,
		});

	const [text, setText] = useDebouncedParam(params.q ?? "", (q) =>
		update({ q: q.trim() || undefined }),
	);
	const { data, isLoading, isError, isFetching } = useTransactionSearch(
		toFilter(params),
	);
	const filtered = hasFilters(params);

	const [editing, setEditing] = useState<Transaction | null>(null);

	return (
		<Page>
			<header className="rise-in flex flex-col gap-1.5 pb-6">
				<p className="text-sm text-muted-foreground" aria-live="polite">
					{data ? m.search_count({ count: data.total }) : m.search_subtitle()}
				</p>
				<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
					{m.nav_search()}
				</h1>
			</header>

			<div className="flex flex-col gap-4">
				<div
					className="rise-in flex min-h-14 items-center gap-3 rounded-full border bg-card px-5 focus-within:ring-2 focus-within:ring-ring"
					style={{ "--i": 1 } as CSSProperties}
				>
					<Search className="size-5 text-muted-foreground" aria-hidden="true" />
					<label htmlFor={searchId} className="sr-only">
						{m.nav_search()}
					</label>
					<input
						id={searchId}
						type="search"
						// biome-ignore lint/a11y/noAutofocus: the page exists to type a search
						autoFocus
						value={text}
						onChange={(event) => setText(event.target.value)}
						placeholder={m.search_placeholder()}
						className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
					/>
				</div>

				<Filters params={params} update={update} filtered={filtered} />

				{isLoading ? (
					<PageSkeleton variant="list" />
				) : isError || !data ? (
					<Notice tone="error">{m.search_error()}</Notice>
				) : (
					<div
						className={cn(
							"flex flex-col gap-4 transition-opacity",
							isFetching && "opacity-70",
						)}
					>
						<Totals
							total={data.total}
							moneyOut={data.moneyOut}
							moneyIn={data.moneyIn}
						/>
						{data.total === 0 ? (
							<Notice>
								{params.q || filtered
									? m.search_no_match()
									: m.transactions_empty()}
							</Notice>
						) : (
							<>
								<Results transactions={data.transactions} onEdit={setEditing} />
								{data.total > data.transactions.length && (
									<p className="text-center text-sm text-muted-foreground">
										{m.search_more({
											shown: data.transactions.length,
											total: data.total,
										})}
									</p>
								)}
							</>
						)}
					</div>
				)}
			</div>

			<EditTransactionDialog
				transaction={editing}
				onClose={() => setEditing(null)}
			/>
		</Page>
	);
}

function Filters({
	params,
	update,
	filtered,
}: {
	params: SearchParams;
	update: (patch: Partial<SearchParams>) => void;
	filtered: boolean;
}) {
	const { data: categories } = useCategories();
	const minId = useId();
	const maxId = useId();
	const fromId = useId();
	const toId = useId();
	const [min, setMin] = useDebouncedParam(
		params.min === undefined ? "" : String(params.min),
		(value) => update({ min: parseAmount(value) }),
	);
	const [max, setMax] = useDebouncedParam(
		params.max === undefined ? "" : String(params.max),
		(value) => update({ max: parseAmount(value) }),
	);

	const selected = new Set(params.categories ?? []);
	const categoryCount = selected.size + (params.uncategorized ? 1 : 0);
	const toggleCategory = (id: number) => {
		const next = new Set(selected);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		update({ categories: [...next] });
	};

	const directions: {
		value: SearchParams["direction"];
		label: string;
	}[] = [
		{ value: undefined, label: m.search_direction_all() },
		{ value: "out", label: m.transactions_money_out() },
		{ value: "in", label: m.transactions_money_in() },
	];

	const fieldClass =
		"h-10 rounded-full bg-card px-4 text-sm font-figures shadow-none";

	return (
		<div
			className="rise-in flex flex-wrap items-end gap-x-3 gap-y-3"
			style={{ "--i": 2 } as CSSProperties}
		>
			<fieldset className="flex rounded-full border bg-card p-1">
				<legend className="sr-only">{m.search_direction()}</legend>
				{directions.map((direction) => {
					const on = params.direction === direction.value;
					return (
						<button
							key={direction.label}
							type="button"
							aria-pressed={on}
							onClick={() => update({ direction: direction.value })}
							className={cn(
								"min-h-8 rounded-full px-3.5 text-sm font-medium transition-colors",
								on
									? "bg-foreground text-background"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							{direction.label}
						</button>
					);
				})}
			</fieldset>

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						className="h-10 rounded-full bg-card px-4 font-medium"
					>
						{categoryCount > 0
							? m.search_categories_count({ count: categoryCount })
							: m.search_categories_any()}
						<ChevronDown className="size-4" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					className="max-h-80 min-w-56 overflow-y-auto"
				>
					{(categories ?? []).map((category) => (
						<DropdownMenuItem
							key={category.id}
							onSelect={(event) => {
								event.preventDefault();
								toggleCategory(category.id);
							}}
						>
							<Check
								className={cn(
									"size-4",
									!selected.has(category.id) && "invisible",
								)}
							/>
							{category.name}
						</DropdownMenuItem>
					))}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						onSelect={(event) => {
							event.preventDefault();
							update({ uncategorized: !params.uncategorized });
						}}
					>
						<Check
							className={cn("size-4", !params.uncategorized && "invisible")}
						/>
						{m.transaction_no_category()}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>

			<div className="flex items-end gap-2">
				<div className="grid gap-1">
					<label htmlFor={minId} className="px-1 text-xs text-muted-foreground">
						{m.search_amount_min()}
					</label>
					<Input
						id={minId}
						inputMode="decimal"
						value={min}
						onChange={(event) => setMin(event.target.value)}
						className={cn(fieldClass, "w-28")}
					/>
				</div>
				<div className="grid gap-1">
					<label htmlFor={maxId} className="px-1 text-xs text-muted-foreground">
						{m.search_amount_max()}
					</label>
					<Input
						id={maxId}
						inputMode="decimal"
						value={max}
						onChange={(event) => setMax(event.target.value)}
						className={cn(fieldClass, "w-28")}
					/>
				</div>
			</div>

			<div className="flex items-end gap-2">
				<div className="grid gap-1">
					<label
						htmlFor={fromId}
						className="px-1 text-xs text-muted-foreground"
					>
						{m.search_date_from()}
					</label>
					<Input
						id={fromId}
						type="date"
						value={params.from ?? ""}
						max={params.to}
						onChange={(event) =>
							update({ from: event.target.value || undefined })
						}
						className={cn(fieldClass, "w-40")}
					/>
				</div>
				<div className="grid gap-1">
					<label htmlFor={toId} className="px-1 text-xs text-muted-foreground">
						{m.search_date_to()}
					</label>
					<Input
						id={toId}
						type="date"
						value={params.to ?? ""}
						min={params.from}
						onChange={(event) =>
							update({ to: event.target.value || undefined })
						}
						className={cn(fieldClass, "w-40")}
					/>
				</div>
			</div>

			{filtered && (
				<Button
					variant="ghost"
					className="h-10 rounded-full"
					onClick={() =>
						update({
							categories: undefined,
							uncategorized: undefined,
							direction: undefined,
							min: undefined,
							max: undefined,
							from: undefined,
							to: undefined,
						})
					}
				>
					<X />
					{m.search_clear_filters()}
				</Button>
			)}
		</div>
	);
}

function Totals({
	total,
	moneyOut,
	moneyIn,
}: {
	total: number;
	moneyOut: number;
	moneyIn: number;
}) {
	const figures = [
		{ label: m.search_matches(), value: total, format: String },
		{
			label: m.transactions_money_out(),
			value: moneyOut,
			format: formatCurrencyRounded,
		},
		{
			label: m.transactions_money_in(),
			value: moneyIn,
			format: formatCurrencyRounded,
			className: "text-income",
		},
		{
			label: m.search_net(),
			value: moneyIn - moneyOut,
			format: formatCurrencyRounded,
		},
	];
	return (
		<Tile index={3} label={m.search_totals()} className="py-5">
			<dl className="flex flex-wrap gap-x-10 gap-y-3">
				{figures.map((figure) => (
					<div key={figure.label}>
						<dt className="text-xs text-muted-foreground">{figure.label}</dt>
						<dd>
							<AnimatedNumber
								value={figure.value}
								format={figure.format}
								className={cn(
									"font-figures mt-1 block text-2xl font-semibold tracking-[-0.03em]",
									figure.className,
								)}
							/>
						</dd>
					</div>
				))}
			</dl>
		</Tile>
	);
}

/** Matches grouped by month, newest first, each linking to its month. */
function Results({
	transactions,
	onEdit,
}: {
	transactions: Transaction[];
	onEdit: (transaction: Transaction) => void;
}) {
	const months = new Map<string, Transaction[]>();
	for (const t of transactions) {
		const month = t.date.slice(0, 7);
		months.set(month, [...(months.get(month) ?? []), t]);
	}

	return (
		<div className="flex flex-col gap-4">
			{[...months.entries()].map(([month, items], index) => {
				const headingId = `search-month-${month}`;
				const out = items.reduce((sum, t) => sum + Math.min(t.amount, 0), 0);
				return (
					<section
						key={month}
						aria-labelledby={headingId}
						className="rise-in overflow-hidden rounded-[calc(var(--radius)*2.2)] border bg-card"
						style={{ "--i": Math.min(index + 4, 12) } as CSSProperties}
					>
						<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b px-5 py-3.5">
							<h2
								id={headingId}
								className="font-display text-lg font-bold tracking-[-0.03em]"
							>
								{formatMonthLabel(month)}
							</h2>
							<div className="flex items-baseline gap-4 text-sm text-muted-foreground">
								{out < 0 && (
									<span className="font-figures">{formatCurrency(out)}</span>
								)}
								<Link
									to="/transactions"
									search={{ month }}
									className="font-medium text-foreground underline-offset-4 hover:underline"
								>
									{m.search_open_month()}
								</Link>
							</div>
						</div>
						<div className="overflow-x-auto">
							<table className="w-full min-w-[40rem] border-separate border-spacing-0 text-[0.9375rem]">
								<thead className="sr-only">
									<tr>
										<th scope="col">{m.transaction_date()}</th>
										<th scope="col">{m.transaction_description()}</th>
										<th scope="col">{m.transaction_category()}</th>
										<th scope="col">{m.transaction_amount()}</th>
									</tr>
								</thead>
								<tbody>
									{items.map((t, row) => {
										const cell = cn(
											"px-3 py-3 align-top",
											row < items.length - 1 && "border-b",
										);
										return (
											<ClickableRow
												key={t.id}
												onActivate={() => onEdit(t)}
												className={cn(
													t.category === null && "bg-expense/[0.07]",
												)}
											>
												<td
													className={cn(
														cell,
														"w-24 pl-5 whitespace-nowrap text-muted-foreground",
													)}
												>
													{formatShortDate(t.date)}
												</td>
												<td
													className={cn(
														cell,
														"font-medium [overflow-wrap:anywhere]",
													)}
												>
													<RowButton
														aria-haspopup="dialog"
														onClick={() => onEdit(t)}
													>
														{t.description}
													</RowButton>
												</td>
												<td className={cn(cell, "w-[26%]")}>
													<TransactionCategoryCell transaction={t} />
												</td>
												<td
													className={cn(
														cell,
														"font-figures w-36 pr-5 text-right font-semibold whitespace-nowrap",
														t.amount > 0 && "text-income",
													)}
												>
													{formatCurrency(t.amount)}
												</td>
											</ClickableRow>
										);
									})}
								</tbody>
							</table>
						</div>
					</section>
				);
			})}
		</div>
	);
}
