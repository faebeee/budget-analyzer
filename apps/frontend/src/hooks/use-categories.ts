import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type CreateCategoryInput,
	categoriesApi,
	type UpdateCategoryInput,
} from "#/api/categories";
import { categoryRulesQueryKey } from "#/hooks/use-category-rules";
import { goalsQueryKey } from "#/hooks/use-goals";

export const categoriesQueryKey = ["categories"] as const;

export function useCategories() {
	return useQuery({
		queryKey: categoriesQueryKey,
		queryFn: categoriesApi.list,
	});
}

export function useCreateCategory() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: CreateCategoryInput) => categoriesApi.create(input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: categoriesQueryKey });
			// Goals and rules show their category.
			queryClient.invalidateQueries({ queryKey: goalsQueryKey });
			queryClient.invalidateQueries({ queryKey: categoryRulesQueryKey });
		},
	});
}

export function useUpdateCategory() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({ id, input }: { id: number; input: UpdateCategoryInput }) =>
			categoriesApi.update(id, input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: categoriesQueryKey });
			// Goals and rules show their category.
			queryClient.invalidateQueries({ queryKey: goalsQueryKey });
			queryClient.invalidateQueries({ queryKey: categoryRulesQueryKey });
		},
	});
}

export function useDeleteCategory() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: number) => categoriesApi.remove(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: categoriesQueryKey });
			// Goals and rules show their category.
			queryClient.invalidateQueries({ queryKey: goalsQueryKey });
			queryClient.invalidateQueries({ queryKey: categoryRulesQueryKey });
		},
	});
}
