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

export interface TransactionSearch {
	/** Words that must all appear in the description, category or amount. */
	text?: string;
	categoryIds?: number[];
	/** Also match transactions without a category. */
	uncategorized?: boolean;
	direction?: "out" | "in";
	/** Bounds on the amount's size, ignoring its sign. */
	minAmount?: number;
	maxAmount?: number;
	/** `YYYY-MM-DD`, inclusive. */
	from?: string;
	to?: string;
	limit?: number;
}

export interface TransactionSearchResult {
	/** The newest matches, up to the limit. */
	transactions: Transaction[];
	total: number;
	/** Money out across all matches, as a positive number. */
	moneyOut: number;
	moneyIn: number;
}

export interface SuggestedCategory {
	categoryId: number;
	categoryName: string;
	confidence: number;
}

export const transactionsApi = {
	list: (month?: string) => call<Transaction[]>("list_transactions", { month }),
	search: (filter: TransactionSearch) =>
		call<TransactionSearchResult>("search_transactions", { filter }),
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
