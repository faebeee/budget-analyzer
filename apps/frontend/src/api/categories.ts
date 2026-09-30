import { apiClient } from "#/lib/api-client";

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
	createdAt: string;
	updatedAt: string;
}

export interface CreateCategoryInput {
	name: string;
	monthlyLimit: number;
	type: CategoryType;
}

export type UpdateCategoryInput = Partial<CreateCategoryInput>;

const BASE_PATH = "/categories";

export const categoriesApi = {
	list: () => apiClient.get<Category[]>(BASE_PATH),
	get: (id: number) => apiClient.get<Category>(`${BASE_PATH}/${id}`),
	create: (input: CreateCategoryInput) =>
		apiClient.post<Category>(BASE_PATH, input),
	update: (id: number, input: UpdateCategoryInput) =>
		apiClient.patch<Category>(`${BASE_PATH}/${id}`, input),
	remove: (id: number) => apiClient.delete<Category>(`${BASE_PATH}/${id}`),
};
