import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ImportConfig, importApi } from "#/api/import";

export function useImportPreview() {
	return useMutation({
		mutationFn: ({ file, config }: { file: File; config: ImportConfig }) =>
			importApi.preview(file, config),
	});
}

export function useImportPersist() {
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: ({ file, config }: { file: File; config: ImportConfig }) =>
			importApi.persist(file, config),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["transactions"] });
		},
	});
}
