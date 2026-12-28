import { call } from "#/lib/api-client";

/** Descriptions that contain `text` get the category when imported. */
export interface CategoryRule {
	id: number;
	text: string;
	categoryId: number;
	categoryName: string;
	/** Uncategorized transactions that `apply` would give this category. */
	pending: number;
}

export interface CategoryRuleInput {
	text: string;
	categoryId: number;
}

export const categoryRulesApi = {
	list: () => call<CategoryRule[]>("list_category_rules"),
	create: (input: CategoryRuleInput) =>
		call<CategoryRule>("create_category_rule", { input }),
	update: (id: number, input: CategoryRuleInput) =>
		call<CategoryRule>("update_category_rule", { id, input }),
	remove: (id: number) => call<CategoryRule>("delete_category_rule", { id }),
	/** Returns how many transactions got a category. */
	apply: () => call<number>("apply_category_rules"),
};
