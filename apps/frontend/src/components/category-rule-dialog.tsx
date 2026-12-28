import { type FormEvent, useId, useState } from "react";
import type { CategoryRule, CategoryRuleInput } from "#/api/category-rules";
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
import { useCategories } from "#/hooks/use-categories";
import { m } from "#/paraglide/messages";

const MAX_TEXT_LENGTH = 100;

/** Texts that only differ in case or white space are the same rule. */
function normalize(text: string): string {
	return text.trim().split(/\s+/).join(" ").toLowerCase();
}

export function CategoryRuleDialog({
	rule,
	rules,
	saving,
	onSave,
	onCancel,
}: {
	/** The rule to change; none to add one. */
	rule: CategoryRule | null;
	rules: readonly CategoryRule[];
	saving: boolean;
	onSave: (input: CategoryRuleInput) => void;
	onCancel: () => void;
}) {
	const textId = useId();
	const hintId = useId();
	const categoryId = useId();
	const { data: categories } = useCategories();
	const [text, setText] = useState(rule?.text ?? "");
	const [category, setCategory] = useState(rule ? String(rule.categoryId) : "");
	const taken = rules.some(
		(other) =>
			other.id !== rule?.id && normalize(other.text) === normalize(text),
	);
	const valid = text.trim() !== "" && category !== "" && !taken;

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (valid && !saving) {
			onSave({ text: text.trim(), categoryId: Number(category) });
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onCancel()}>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>
							{rule ? m.rules_edit_title() : m.rules_add_title()}
						</DialogTitle>
						<DialogDescription>{m.rules_dialog_body()}</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={textId}>{m.rules_text()}</Label>
						<Input
							id={textId}
							value={text}
							maxLength={MAX_TEXT_LENGTH}
							placeholder={m.rules_text_placeholder()}
							autoComplete="off"
							aria-invalid={taken}
							aria-describedby={hintId}
							onChange={(event) => setText(event.target.value)}
						/>
						<p
							id={hintId}
							aria-live="polite"
							className="min-h-4 text-xs text-muted-foreground"
						>
							{taken && m.rules_text_taken()}
						</p>
					</div>
					<div className="grid gap-2">
						<Label htmlFor={categoryId}>{m.transaction_category()}</Label>
						<Select value={category} onValueChange={setCategory}>
							<SelectTrigger id={categoryId} className="w-full">
								<SelectValue placeholder={m.rules_category_placeholder()} />
							</SelectTrigger>
							<SelectContent>
								{categories?.map((item) => (
									<SelectItem key={item.id} value={String(item.id)}>
										{item.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<DialogFooter>
						<Button type="button" variant="ghost" onClick={onCancel}>
							{m.category_cancel()}
						</Button>
						<Button type="submit" disabled={!valid || saving}>
							{m.category_save()}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
