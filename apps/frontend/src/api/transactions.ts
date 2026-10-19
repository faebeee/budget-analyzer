import type { Category } from "#/api/categories";
import { apiClient } from "#/lib/api-client";

export interface Transaction {
	id: number;
	date: string;
	amount: number;
	description: string;
	category: Category | null;
	isYearly: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface CreateTransactionInput {
	date: string;
	amount: number;
	description: string;
	categoryId?: number | null;
	isYearly?: boolean;
}

export interface UpdateTransactionInput {
	date?: string;
	amount?: number;
	description?: string;
	categoryId?: number | null;
	isYearly?: boolean;
}

export interface SuggestedCategory {
	categoryId: number;
	categoryName: string;
	confidence: number;
}

const BASE_PATH = "/transactions";

export const transactionsApi = {
	list: (month?: string) =>
		apiClient.get<Transaction[]>(
			month ? `${BASE_PATH}?month=${encodeURIComponent(month)}` : BASE_PATH,
		),
	listMonths: () => apiClient.get<string[]>(`${BASE_PATH}/months`),
	listYears: () => apiClient.get<string[]>(`${BASE_PATH}/years`),
	get: (id: number) => apiClient.get<Transaction>(`${BASE_PATH}/${id}`),
	create: (input: CreateTransactionInput) =>
		apiClient.post<Transaction>(BASE_PATH, input),
	update: (id: number, input: UpdateTransactionInput) =>
		apiClient.patch<Transaction>(`${BASE_PATH}/${id}`, input),
	remove: (id: number) => apiClient.delete<Transaction>(`${BASE_PATH}/${id}`),
	suggestedCategory: (id: number) =>
		apiClient.get<SuggestedCategory | null>(
			`${BASE_PATH}/${id}/suggested-category`,
		),
};
