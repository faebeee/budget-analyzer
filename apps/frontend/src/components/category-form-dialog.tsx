import { useEffect, useState } from "react";
import { z } from "zod";
import { type Category, CategoryType } from "#/api/categories";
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
import { Textarea } from "#/components/ui/textarea";
import { m } from "#/paraglide/messages";

const categoryFormSchema = z.object({
	name: z.string().trim().min(1, m.category_name_required()),
	monthlyLimit: z
		.number({ error: m.category_monthly_limit_invalid() })
		.min(0, m.category_monthly_limit_invalid()),
	type: z.enum(CategoryType),
	description: z.string().trim(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

interface CategoryFormDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	category?: Category | null;
	onSubmit: (values: CategoryFormValues) => Promise<void> | void;
	isSubmitting?: boolean;
}

const emptyValues = {
	name: "",
	monthlyLimit: "",
	type: CategoryType.Expense as CategoryType,
};

export function CategoryFormDialog({
	open,
	onOpenChange,
	category,
	onSubmit,
	isSubmitting,
}: CategoryFormDialogProps) {
	const [name, setName] = useState("");
	const [monthlyLimit, setMonthlyLimit] = useState("");
	const [type, setType] = useState<CategoryType>(CategoryType.Expense);
	const [description, setDescription] = useState("");
	const [errors, setErrors] = useState<Record<string, string>>({});

	useEffect(() => {
		if (open) {
			setName(category?.name ?? emptyValues.name);
			setMonthlyLimit(
				category ? String(category.monthlyLimit) : emptyValues.monthlyLimit,
			);
			setType(category?.type ?? emptyValues.type);
			setDescription(category?.description ?? "");
			setErrors({});
		}
	}, [open, category]);

	const handleSubmit = async (event: React.FormEvent) => {
		event.preventDefault();

		const result = categoryFormSchema.safeParse({
			name,
			monthlyLimit: Number(monthlyLimit),
			type,
			description,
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
							{category ? m.category_edit() : m.category_new()}
						</DialogTitle>
						<DialogDescription>{m.categories_subtitle()}</DialogDescription>
					</DialogHeader>

					<div className="grid gap-4 py-4">
						<div className="grid gap-2">
							<Label htmlFor="category-name">{m.category_name()}</Label>
							<Input
								id="category-name"
								value={name}
								onChange={(event) => setName(event.target.value)}
								aria-invalid={Boolean(errors.name)}
								autoFocus
							/>
							{errors.name && (
								<p className="text-sm text-destructive">{errors.name}</p>
							)}
						</div>

						<div className="grid gap-2">
							<Label htmlFor="category-monthly-limit">
								{m.category_monthly_limit()}
							</Label>
							<Input
								id="category-monthly-limit"
								type="number"
								step="0.01"
								min="0"
								value={monthlyLimit}
								onChange={(event) => setMonthlyLimit(event.target.value)}
								aria-invalid={Boolean(errors.monthlyLimit)}
							/>
							{errors.monthlyLimit && (
								<p className="text-sm text-destructive">
									{errors.monthlyLimit}
								</p>
							)}
						</div>

						<div className="grid gap-2">
							<Label htmlFor="category-type">{m.category_type()}</Label>
							<Select
								value={type}
								onValueChange={(value) => setType(value as CategoryType)}
							>
								<SelectTrigger id="category-type" className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={CategoryType.Expense}>
										{m.category_type_expense()}
									</SelectItem>
									<SelectItem value={CategoryType.Income}>
										{m.category_type_income()}
									</SelectItem>
								</SelectContent>
							</Select>
						</div>

						<div className="grid gap-2">
							<Label htmlFor="category-description">
								{m.category_description()}
							</Label>
							<Textarea
								id="category-description"
								value={description}
								onChange={(event) => setDescription(event.target.value)}
							/>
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
