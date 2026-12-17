import { Check, Sparkles } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { CategoryType } from "#/api/categories";
import type { Transaction } from "#/api/transactions";
import { Button } from "#/components/ui/button";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { useCategories } from "#/hooks/use-categories";
import {
	useSuggestedCategory,
	useUpdateTransaction,
} from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { isOverlayOpen, isTyping } from "#/lib/commands";
import { formatCurrency } from "#/lib/format";
import { formatShortDate } from "#/lib/insights";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

/** How many category chips a card offers next to the full list. */
const CHIP_COUNT = 4;

/**
 * Uncategorized transactions as a stack of cards: pick a category (the
 * suggested one is preselected), save, and the next card rises into place.
 */
export function SortDeck({ transactions }: { transactions: Transaction[] }) {
	const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
	const queue = transactions.filter((t) => !skipped.has(t.id));
	const current = queue[0];

	if (!current) {
		return (
			<div className="deck-in flex h-full min-h-72 flex-col items-center justify-center gap-3 rounded-[calc(var(--radius)*2.2)] border border-dashed p-6 text-center">
				<span className="grid size-16 place-items-center rounded-full bg-primary text-primary-foreground">
					<Check className="size-8" strokeWidth={3} />
				</span>
				<p className="font-display text-xl font-bold tracking-[-0.02em]">
					{transactions.length === 0 ? m.sort_all_done() : m.sort_skipped_all()}
				</p>
				<p className="text-sm text-muted-foreground">
					{transactions.length === 0
						? m.sort_all_done_body()
						: m.sort_skipped_all_body()}
				</p>
				{skipped.size > 0 && (
					<Button variant="outline" onClick={() => setSkipped(new Set())}>
						{m.sort_start_over()}
					</Button>
				)}
			</div>
		);
	}

	return (
		<div className="relative flex h-full min-h-80 flex-col pb-6">
			{queue.length > 1 && (
				<div
					aria-hidden="true"
					className="absolute inset-x-7 top-5 bottom-0 translate-y-4 scale-[0.94] rounded-[calc(var(--radius)*2.2)] bg-muted"
				/>
			)}
			<SortCard
				key={current.id}
				transaction={current}
				position={transactions.length - queue.length + 1}
				count={transactions.length}
				onSkip={() => setSkipped((prev) => new Set(prev).add(current.id))}
			/>
		</div>
	);
}

function SortCard({
	transaction,
	position,
	count,
	onSkip,
}: {
	transaction: Transaction;
	position: number;
	count: number;
	onSkip: () => void;
}) {
	const { data: categories } = useCategories();
	const { data: suggestion } = useSuggestedCategory(transaction.id, true);
	const updateTransaction = useUpdateTransaction();
	const [picked, setPicked] = useState<number | null>(null);

	const type =
		transaction.amount < 0 ? CategoryType.Expense : CategoryType.Income;
	const fitting = (categories ?? []).filter((c) => c.type === type);
	const chips = [
		...(suggestion
			? fitting.filter((c) => c.id === suggestion.categoryId)
			: []),
		...fitting.filter((c) => c.id !== suggestion?.categoryId),
	].slice(0, CHIP_COUNT);
	const selected = picked ?? suggestion?.categoryId ?? chips[0]?.id ?? null;
	// The full list offers every category, the transaction's own type first,
	// so a booking can also be filed under the other type.
	const otherType =
		type === CategoryType.Expense ? CategoryType.Income : CategoryType.Expense;
	const groups = [type, otherType]
		.map((groupType) => ({
			type: groupType,
			categories: (categories ?? []).filter((c) => c.type === groupType),
		}))
		.filter((group) => group.categories.length > 0);
	const selectedName = categories?.find((c) => c.id === selected)?.name;

	const save = async () => {
		if (selected === null) return;
		try {
			await updateTransaction.mutateAsync({
				id: transaction.id,
				input: { categoryId: selected },
			});
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	// 1–4 pick a chip, Enter saves, S skips: unless typing, a menu or dialog
	// is open, or a button has focus (Enter belongs to that button then).
	const onKey = useEffectEvent((event: KeyboardEvent) => {
		if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
		if (isTyping(event.target) || isOverlayOpen()) return;
		const focused = document.activeElement;
		const onControl =
			focused instanceof HTMLElement &&
			focused !== document.body &&
			focused.closest("button, a, [role='button']") !== null;
		const chip = Number(event.key);
		if (Number.isInteger(chip) && chip >= 1 && chip <= chips.length) {
			event.preventDefault();
			setPicked(chips[chip - 1].id);
		} else if (event.key === "Enter" && !onControl) {
			event.preventDefault();
			void save();
		} else if (event.key.toLowerCase() === "s" && !event.shiftKey) {
			event.preventDefault();
			onSkip();
		}
	});
	useEffect(() => {
		const listener = (event: KeyboardEvent) => onKey(event);
		window.addEventListener("keydown", listener);
		return () => window.removeEventListener("keydown", listener);
	}, []);

	return (
		<article
			aria-label={transaction.description}
			aria-keyshortcuts="1 2 3 4 Enter S"
			className="deck-in relative flex flex-1 flex-col gap-3 rounded-[calc(var(--radius)*2.2)] bg-foreground p-6 text-background shadow-[0_30px_60px_-30px_oklch(0_0_0/0.6)]"
		>
			<div className="flex justify-between gap-4 text-sm opacity-75">
				<span>{formatShortDate(transaction.date)}</span>
				<span className="font-figures">
					{m.sort_position({ position, count })}
				</span>
			</div>
			<div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
				<h3 className="font-display min-w-0 text-2xl leading-tight font-bold tracking-[-0.03em] [overflow-wrap:anywhere]">
					{transaction.description}
				</h3>
				<span className="font-figures text-3xl font-semibold tracking-[-0.03em]">
					{formatCurrency(transaction.amount)}
				</span>
			</div>
			{suggestion && (
				<p className="flex items-center gap-1.5 text-sm opacity-75">
					<Sparkles className="size-4" />
					{m.sort_suggestion({
						name: suggestion.categoryName,
						percent: Math.round(suggestion.confidence * 100),
					})}
				</p>
			)}
			<fieldset className="flex flex-wrap gap-2">
				<legend className="sr-only">{m.transaction_category()}</legend>
				{chips.map((category, index) => {
					const on = category.id === selected;
					return (
						<button
							key={category.id}
							type="button"
							aria-pressed={on}
							aria-keyshortcuts={String(index + 1)}
							onClick={() => setPicked(category.id)}
							className={cn(
								"inline-flex min-h-10 items-center gap-2 rounded-full border-[1.5px] border-background px-3.5 text-sm font-semibold transition-colors",
								on ? "bg-background text-foreground" : "hover:bg-background/10",
							)}
						>
							<span
								aria-hidden="true"
								className="font-figures text-xs font-medium opacity-60"
							>
								{index + 1}
							</span>
							{category.name}
						</button>
					);
				})}
				<Select
					value={
						selected !== null && !chips.some((c) => c.id === selected)
							? String(selected)
							: ""
					}
					onValueChange={(value) => setPicked(Number(value))}
					disabled={groups.length === 0}
				>
					<SelectTrigger
						aria-label={m.sort_more_categories()}
						className="min-h-10 rounded-full border-[1.5px] border-dashed border-background bg-transparent text-sm font-semibold text-background data-[placeholder]:text-background dark:bg-transparent [&_svg]:text-background"
					>
						<SelectValue placeholder={m.sort_more_categories()} />
					</SelectTrigger>
					<SelectContent>
						{groups.map((group) => (
							<SelectGroup key={group.type}>
								<SelectLabel>
									{group.type === CategoryType.Income
										? m.category_type_income()
										: m.category_type_expense()}
								</SelectLabel>
								{group.categories.map((category) => (
									<SelectItem key={category.id} value={String(category.id)}>
										{category.name}
									</SelectItem>
								))}
							</SelectGroup>
						))}
					</SelectContent>
				</Select>
			</fieldset>
			<div className="mt-auto flex flex-wrap gap-2 pt-1">
				<button
					type="button"
					onClick={onSkip}
					aria-keyshortcuts="S"
					className="min-h-12 rounded-full bg-background/15 px-5 text-[0.9375rem] font-semibold transition-colors hover:bg-background/25"
				>
					{m.sort_skip()}
				</button>
				<button
					type="button"
					onClick={save}
					disabled={selected === null || updateTransaction.isPending}
					className="min-h-12 flex-1 rounded-full bg-primary px-5 text-[0.9375rem] font-semibold text-primary-foreground transition-opacity disabled:opacity-50"
				>
					{selectedName
						? m.sort_save_as({ name: selectedName })
						: m.sort_no_categories()}
				</button>
			</div>
		</article>
	);
}
