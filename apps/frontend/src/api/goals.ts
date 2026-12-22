import type { Category } from "#/api/categories";
import { call } from "#/lib/api-client";

export interface MonthAmount {
	/** `YYYY-MM`. */
	month: string;
	amount: number;
}

export interface Goal {
	id: number;
	name: string;
	target: number;
	/** Saved before the goal started, outside the tracked transactions. */
	startingAmount: number;
	category: Category | null;
	/** `YYYY-MM-DD`. */
	startDate: string;
	/** `YYYY-MM-DD`. */
	targetDate: string;
	/** Set when the goal was marked as reached by hand. */
	achievedAt: string | null;
	/** Money put toward the goal per month since the start date, from the
	 * category's transactions. Months without any are left out. */
	contributions: MonthAmount[];
	/** The category's first transaction before the start date, if any. */
	earlierTransactionDate: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface CreateGoalInput {
	name: string;
	target: number;
	startingAmount: number;
	categoryId: number | null;
	startDate: string;
	targetDate: string;
}

export type UpdateGoalInput = Partial<CreateGoalInput> & {
	achieved?: boolean;
};

export const goalsApi = {
	list: () => call<Goal[]>("list_goals"),
	get: (id: number) => call<Goal>("get_goal", { id }),
	create: (input: CreateGoalInput) => call<Goal>("create_goal", { input }),
	update: (id: number, input: UpdateGoalInput) =>
		call<Goal>("update_goal", { id, input }),
	remove: (id: number) => call<Goal>("delete_goal", { id }),
};
