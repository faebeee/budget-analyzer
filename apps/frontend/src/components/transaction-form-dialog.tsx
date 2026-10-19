import { useEffect, useId, useState } from "react";
import { z } from "zod";
import { CategoryType } from "#/api/categories";
import type { Transaction } from "#/api/transactions";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { useCategories } from "#/hooks/use-categories";
import { m } from "#/paraglide/messages";

const NO_CATEGORY_VALUE = "none";

const transactionFormSchema = z.object({
	date: z.string().trim().min(1, m.transaction_date_required()),
	description: z.string().trim().min(1, m.transaction_description_required()),
	amount: z
		.number({ error: m.transaction_amount_invalid() })
		.refine((value) => Number.isFinite(value), {
			message: m.transaction_amount_invalid(),
		}),
	categoryId: z.number().nullable(),
	isYearly: z.boolean(),
});

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;

interface TransactionFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	transaction?: Transaction | null;
	onSubmit: (values: TransactionFormValues) => Promise<void> | void;
	isSubmitting?: boolean;
}

function toDateInputValue(date?: string | null): string {
	if (!date) return "";
	return date.slice(0, 10);
}

export function TransactionFormDialog({
	open,
	onOpenChange,
	transaction,
	onSubmit,
	isSubmitting,
}: TransactionFormDialogProps) {
	const { data: categories } = useCategories();
	const isYearlySwitchId = useId();

	const [date, setDate] = useState("");
	const [description, setDescription] = useState("");
	const [amount, setAmount] = useState("");
	const [categoryId, setCategoryId] = useState<string>(NO_CATEGORY_VALUE);
	const [isYearly, setIsYearly] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});

	useEffect(() => {
		if (open) {
			setDate(
				transaction
					? toDateInputValue(transaction.date)
					: toDateInputValue(new Date().toISOString()),
			);
			setDescription(transaction?.description ?? "");
			setAmount(transaction ? String(transaction.amount) : "");
			setCategoryId(
				transaction?.category
					? String(transaction.category.id)
					: NO_CATEGORY_VALUE,
			);
			setIsYearly(transaction?.isYearly ?? false);
			setErrors({});
		}
	}, [open, transaction]);

	const handleSubmit = async (event: React.FormEvent) => {
		event.preventDefault();

		const result = transactionFormSchema.safeParse({
			date,
			description,
			amount: Number(amount),
			categoryId: categoryId === NO_CATEGORY_VALUE ? null : Number(categoryId),
			isYearly,
		});

		if (!result.success) {
			const fieldErrors: Record<string, string> = {};
			for (const issue of result.error.issues) {
				const key = issue.path[0];
				if (typeof key === "string" && !fieldErrors[key]) {
					fieldErrors[key] = issue.message;
				}
			}
			setErrors(fieldErrors);
			return;
		}

		await onSubmit(result.data);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<form onSubmit={handleSubmit}>
					<DialogHeader>
						<DialogTitle>
							{transaction ? m.transaction_edit() : m.transaction_new()}
						</DialogTitle>
						<DialogDescription>{m.transactions_subtitle()}</DialogDescription>
					</DialogHeader>

					<div className="grid gap-4 py-4">
						<div className="grid gap-2">
							<Label htmlFor="transaction-date">{m.transaction_date()}</Label>
							<Input
								id="transaction-date"
								type="date"
								value={date}
								onChange={(event) => setDate(event.target.value)}
								aria-invalid={Boolean(errors.date)}
								autoFocus
							/>
							{errors.date && (
								<p className="text-sm text-destructive">{errors.date}</p>
							)}
						</div>

						<div className="grid gap-2">
							<Label htmlFor="transaction-description">
								{m.transaction_description()}
							</Label>
							<Input
								id="transaction-description"
								value={description}
								onChange={(event) => setDescription(event.target.value)}
								aria-invalid={Boolean(errors.description)}
							/>
							{errors.description && (
								<p className="text-sm text-destructive">{errors.description}</p>
							)}
						</div>

						<div className="grid gap-2">
							<Label htmlFor="transaction-amount">
								{m.transaction_amount()}
							</Label>
							<Input
								id="transaction-amount"
								type="number"
								step="0.01"
								value={amount}
								onChange={(event) => setAmount(event.target.value)}
								aria-invalid={Boolean(errors.amount)}
							/>
							{errors.amount && (
								<p className="text-sm text-destructive">{errors.amount}</p>
							)}
						</div>

						<div className="grid gap-2">
							<Label htmlFor="transaction-category">
								{m.transaction_category()}
							</Label>
							<Select value={categoryId} onValueChange={setCategoryId}>
								<SelectTrigger id="transaction-category" className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NO_CATEGORY_VALUE}>
										{m.transaction_no_category()}
									</SelectItem>
									{categories?.map((category) => (
										<SelectItem key={category.id} value={String(category.id)}>
											{category.name}
											{category.type === CategoryType.Income
												? ` (${m.category_type_income()})`
												: ""}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="grid gap-2">
							<label
								htmlFor={isYearlySwitchId}
								className="flex cursor-pointer items-center gap-2 text-sm font-medium"
							>
								<Switch
									id={isYearlySwitchId}
									checked={isYearly}
									onCheckedChange={setIsYearly}
									aria-label={m.transaction_yearly()}
								/>
								{m.transaction_yearly()}
							</label>
							<p className="text-sm text-muted-foreground">
								{m.transaction_yearly_description()}
							</p>
						</div>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isSubmitting}
						>
							{m.category_cancel()}
						</Button>
						<Button type="submit" disabled={isSubmitting}>
							{m.category_save()}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
