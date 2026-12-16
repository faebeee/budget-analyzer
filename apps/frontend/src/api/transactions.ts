import type { Category } from "#/api/categories";
import { call } from "#/lib/api-client";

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

export const transactionsApi = {
	list: (month?: string) => call<Transaction[]>("list_transactions", { month }),
	listMonths: () => call<string[]>("list_transaction_months"),
	listYears: () => call<string[]>("list_transaction_years"),
	get: (id: number) => call<Transaction>("get_transaction", { id }),
	create: (input: CreateTransactionInput) =>
		call<Transaction>("create_transaction", { input }),
	update: (id: number, input: UpdateTransactionInput) =>
		call<Transaction>("update_transaction", { id, input }),
	remove: (id: number) => call<Transaction>("delete_transaction", { id }),
	suggestedCategory: (id: number) =>
		call<SuggestedCategory | null>("suggest_category", { id }),
};
