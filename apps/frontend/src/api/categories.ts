import { call } from "#/lib/api-client";

export const CategoryType = {
	Expense: "expense",
	Income: "income",
} as const;

export type CategoryType = (typeof CategoryType)[keyof typeof CategoryType];

export interface Category {
	id: number;
	name: string;
	monthlyLimit: number;
	type: CategoryType;
	/** Empty if there is none. */
	description: string;
	createdAt: string;
	updatedAt: string;
}

export interface CreateCategoryInput {
	name: string;
	monthlyLimit: number;
	type: CategoryType;
	description?: string;
}

export type UpdateCategoryInput = Partial<CreateCategoryInput>;

export const categoriesApi = {
	list: () => call<Category[]>("list_categories"),
	get: (id: number) => call<Category>("get_category", { id }),
	create: (input: CreateCategoryInput) =>
		call<Category>("create_category", { input }),
	update: (id: number, input: UpdateCategoryInput) =>
		call<Category>("update_category", { id, input }),
	remove: (id: number) => call<Category>("delete_category", { id }),
};
