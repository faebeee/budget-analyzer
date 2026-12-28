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
		mutationFn: ({
			file,
			config,
			excluded,
		}: {
			file: File;
			config: ImportConfig;
			excluded: number[];
		}) => importApi.persist(file, config, excluded),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["transactions"] });
		},
	});
}
