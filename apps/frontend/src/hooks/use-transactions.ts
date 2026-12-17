import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type CreateTransactionInput,
	transactionsApi,
	type UpdateTransactionInput,
} from "#/api/transactions";

export const transactionsQueryKey = (month?: string) =>
	["transactions", month] as const;

export const transactionsMonthsQueryKey = ["transactions", "months"] as const;
export const transactionsYearsQueryKey = ["transactions", "years"] as const;

export function useTransactions(month?: string) {
	return useQuery({
		queryKey: transactionsQueryKey(month),
		queryFn: () => transactionsApi.list(month),
	});
}

export function useAvailableMonths() {
	return useQuery({
		queryKey: transactionsMonthsQueryKey,
		queryFn: transactionsApi.listMonths,
	});
}

export function useAvailableYears() {
	return useQuery({
		queryKey: transactionsYearsQueryKey,
		queryFn: transactionsApi.listYears,
	});
}

export function suggestedCategoryQueryKey(transactionId: number) {
	return ["transactions", transactionId, "suggested-category"] as const;
}

export function useSuggestedCategory(transactionId: number, enabled: boolean) {
	return useQuery({
		queryKey: suggestedCategoryQueryKey(transactionId),
		queryFn: () => transactionsApi.suggestedCategory(transactionId),
		enabled,
	});
}

function useInvalidateTransactions() {
	const queryClient = useQueryClient();
	return () => {
		queryClient.invalidateQueries({ queryKey: ["transactions"] });
		queryClient.invalidateQueries({ queryKey: ["analytics"] });
	};
}

export function useCreateTransaction() {
	const invalidate = useInvalidateTransactions();
	return useMutation({
		mutationFn: (input: CreateTransactionInput) =>
			transactionsApi.create(input),
		onSuccess: invalidate,
	});
}

export function useUpdateTransaction() {
	const invalidate = useInvalidateTransactions();
	return useMutation({
		mutationFn: ({
			id,
			input,
		}: {
			id: number;
			input: UpdateTransactionInput;
		}) => transactionsApi.update(id, input),
		onSuccess: invalidate,
	});
}

export function useDeleteTransaction() {
	const invalidate = useInvalidateTransactions();
	return useMutation({
		mutationFn: (id: number) => transactionsApi.remove(id),
		onSuccess: invalidate,
	});
}
