import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { type ImportConfig, importApi } from "#/api/import";

/** The columns of a file, once there are a file and a valid header row. */
export function useImportColumns(
	file: File | null,
	delimiter: string,
	headerRowIndex: number | undefined,
) {
	return useQuery({
		queryKey: [
			"import-columns",
			file?.name,
			file?.size,
			file?.lastModified,
			delimiter,
			headerRowIndex,
		],
		queryFn: () =>
			file && headerRowIndex !== undefined
				? importApi.columns(file, delimiter, headerRowIndex)
				: [],
		enabled: file !== null && headerRowIndex !== undefined,
		// The lists stay while the delimiter or header row is being typed.
		placeholderData: keepPreviousData,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});
}

export function useImportDetection() {
	return useMutation({
		mutationFn: ({ file, presets }: { file: File; presets: ImportConfig[] }) =>
			importApi.detect(file, presets),
	});
}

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
