import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { CategoryRule, CategoryRuleInput } from "#/api/category-rules";
import { CategoryRuleDialog } from "#/components/category-rule-dialog";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { useCategories } from "#/hooks/use-categories";
import {
	useApplyCategoryRules,
	useCategoryRules,
	useDeleteCategoryRule,
	useSaveCategoryRule,
} from "#/hooks/use-category-rules";
import { toastError } from "#/lib/error-toast";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/category-rules")({
	component: CategoryRulesCard,
});

function CategoryRulesCard() {
	const { data: rules } = useCategoryRules();
	const { data: categories } = useCategories();
	const saveRule = useSaveCategoryRule();
	const deleteRule = useDeleteCategoryRule();
	const applyRules = useApplyCategoryRules();
	/** The rule in the dialog; "new" for one that isn't saved yet. */
	const [edited, setEdited] = useState<CategoryRule | "new" | null>(null);
	const previous = edited === "new" ? null : edited;
	const pending = (rules ?? []).reduce((sum, rule) => sum + rule.pending, 0);

	const save = async (input: CategoryRuleInput) => {
		try {
			await saveRule.mutateAsync({ id: previous?.id, input });
			setEdited(null);
			toast.success(m.rules_saved({ text: input.text }));
		} catch (error) {
			toastError(error);
		}
	};

	const remove = async ({ id, text, categoryId }: CategoryRule) => {
		try {
			await deleteRule.mutateAsync(id);
			toast.success(m.rules_deleted({ text }), {
				action: {
					label: m.import_preset_undo(),
					onClick: () => {
						saveRule
							.mutateAsync({ input: { text, categoryId } })
							.catch(toastError);
					},
				},
			});
		} catch (error) {
			toastError(error);
		}
	};

	const apply = async () => {
		try {
			const count = await applyRules.mutateAsync();
			toast.success(m.rules_applied({ count: String(count) }));
		} catch (error) {
			toastError(error);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.rules_title()}</CardTitle>
				<CardDescription>{m.rules_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				{rules && rules.length > 0 && (
					<ul className="divide-y rounded-xl border">
						{rules.map((rule) => (
							<li
								key={rule.id}
								className="flex items-center gap-2 py-2 pr-2 pl-4"
							>
								<p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]">
									<span className="min-w-0 font-medium">{rule.text}</span>
									<ArrowRight
										className="size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<span className="min-w-0">{rule.categoryName}</span>
								</p>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={m.import_presets_edit({ name: rule.text })}
									title={m.import_presets_edit({ name: rule.text })}
									onClick={() => setEdited(rule)}
								>
									<Pencil />
								</Button>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={m.import_presets_delete({ name: rule.text })}
									title={m.import_presets_delete({ name: rule.text })}
									disabled={deleteRule.isPending}
									onClick={() => remove(rule)}
								>
									<Trash2 />
								</Button>
							</li>
						))}
					</ul>
				)}
				{rules?.length === 0 && (
					<p className="text-sm text-muted-foreground">{m.rules_empty()}</p>
				)}
				{categories?.length === 0 ? (
					<Button asChild variant="outline">
						<Link to="/categories">{m.rules_no_categories()}</Link>
					</Button>
				) : (
					<div className="flex flex-wrap gap-3">
						<Button variant="outline" onClick={() => setEdited("new")}>
							<Plus />
							{m.rules_add()}
						</Button>
						{pending > 0 && (
							<Button onClick={apply} disabled={applyRules.isPending}>
								<Sparkles />
								{m.rules_apply({ count: String(pending) })}
							</Button>
						)}
					</div>
				)}
			</CardContent>
			{edited && (
				<CategoryRuleDialog
					rule={previous}
					rules={rules ?? []}
					saving={saveRule.isPending}
					onSave={save}
					onCancel={() => setEdited(null)}
				/>
			)}
		</Card>
	);
}
