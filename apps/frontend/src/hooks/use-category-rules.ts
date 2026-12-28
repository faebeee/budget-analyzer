import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type CategoryRuleInput, categoryRulesApi } from "#/api/category-rules";

/** Under `transactions`: rules count the uncategorized ones they match. */
export const categoryRulesQueryKey = [
	"transactions",
	"category-rules",
] as const;

export function useCategoryRules() {
	return useQuery({
		queryKey: categoryRulesQueryKey,
		queryFn: categoryRulesApi.list,
	});
}

/** Adds a rule or, with an id, changes one. */
export function useSaveCategoryRule() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id?: number; input: CategoryRuleInput }) =>
			id === undefined
				? categoryRulesApi.create(input)
				: categoryRulesApi.update(id, input),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: categoryRulesQueryKey }),
	});
}

export function useDeleteCategoryRule() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => categoryRulesApi.remove(id),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: categoryRulesQueryKey }),
	});
}

export function useApplyCategoryRules() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: categoryRulesApi.apply,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["transactions"] });
			queryClient.invalidateQueries({ queryKey: ["analytics"] });
		},
	});
}
