import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	type CreateGoalInput,
	goalsApi,
	type UpdateGoalInput,
} from "#/api/goals";

/** Under "transactions", so any change to transactions refreshes goals. */
export const goalsQueryKey = ["transactions", "goals"] as const;

export function useGoals() {
	return useQuery({ queryKey: goalsQueryKey, queryFn: goalsApi.list });
}

function useInvalidateGoals() {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: goalsQueryKey });
}

export function useCreateGoal() {
	const invalidate = useInvalidateGoals();
	return useMutation({
		mutationFn: (input: CreateGoalInput) => goalsApi.create(input),
		onSuccess: invalidate,
	});
}

export function useUpdateGoal() {
	const invalidate = useInvalidateGoals();
	return useMutation({
		mutationFn: ({ id, input }: { id: number; input: UpdateGoalInput }) =>
			goalsApi.update(id, input),
		onSuccess: invalidate,
	});
}

export function useDeleteGoal() {
	const invalidate = useInvalidateGoals();
	return useMutation({
		mutationFn: (id: number) => goalsApi.remove(id),
		onSuccess: invalidate,
	});
}
