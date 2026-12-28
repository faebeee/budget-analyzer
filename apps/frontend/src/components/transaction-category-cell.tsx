import { Sparkles } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import type { Category } from "#/api/categories";
import type { Transaction } from "#/api/transactions";
import { Button } from "#/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { useCategories } from "#/hooks/use-categories";
import {
	useSuggestedCategory,
	useUpdateTransaction,
} from "#/hooks/use-transactions";
import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

const NO_CATEGORY_VALUE = "none";

interface TransactionCategoryCellProps {
	transaction: Transaction;
}

function getDisplayValue(category: Category | null): string {
	return category?.name ?? m.transaction_no_category();
}

export function TransactionCategoryCell({
	transaction,
}: TransactionCategoryCellProps) {
	const selectId = useId();
	const { data: categories } = useCategories();
	const updateTransaction = useUpdateTransaction();
	const isUncategorized = transaction.category === null;
	const { data: suggestion } = useSuggestedCategory(
		transaction.id,
		isUncategorized,
	);

	const value = transaction.category
		? String(transaction.category.id)
		: NO_CATEGORY_VALUE;

	const applyCategory = async (categoryId: number | null) => {
		try {
			await updateTransaction.mutateAsync({
				id: transaction.id,
				input: { categoryId },
			});
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const handleValueChange = async (newValue: string) => {
		const categoryId = newValue === NO_CATEGORY_VALUE ? null : Number(newValue);
		if (categoryId === (transaction.category?.id ?? null)) {
			return;
		}
		await applyCategory(categoryId);
	};

	const handleAcceptSuggestion = async () => {
		if (!suggestion) {
			return;
		}
		await applyCategory(suggestion.categoryId);
	};

	return (
		<div className="flex flex-col items-center gap-1.5">
			<Select
				value={value}
				onValueChange={handleValueChange}
				disabled={updateTransaction.isPending}
			>
				<SelectTrigger
					id={selectId}
					size="sm"
					className="h-7 w-full px-2"
					aria-label={m.transaction_category()}
				>
					<SelectValue placeholder={getDisplayValue(transaction.category)} />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={NO_CATEGORY_VALUE}>
						{m.transaction_no_category()}
					</SelectItem>
					{categories?.map((category) => (
						<SelectItem key={category.id} value={String(category.id)}>
							{category.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{isUncategorized && suggestion ? (
				<Button
					type="button"
					variant="outline"
					size="xs"
					className="max-w-full text-muted-foreground"
					disabled={updateTransaction.isPending}
					onClick={handleAcceptSuggestion}
					aria-label={m.transaction_suggested_category_accept({
						name: suggestion.categoryName,
					})}
				>
					<Sparkles />
					<span className="truncate">
						{m.transaction_suggested_category({
							name: suggestion.categoryName,
						})}
					</span>
				</Button>
			) : null}
		</div>
	);
}
