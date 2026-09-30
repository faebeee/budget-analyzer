import { apiClient } from "#/lib/api-client";

export interface ImportConfig {
	delimiter?: string;
	headerRowIndex?: number;
	dateColumn: string;
	dateFormat?: string;
	descriptionColumn: string;
	amountColumn?: string;
	creditColumn?: string;
	debitColumn?: string;
	decimalSeparator?: string;
}

export interface ParsedTransaction {
	date: string;
	description: string;
	amount: number;
}

export interface SkippedRow {
	line: number;
	reason: string;
	raw: Record<string, string>;
}

export interface ImportResult {
	transactions: ParsedTransaction[];
	skippedRows: SkippedRow[];
}

export interface PersistResult {
	created: number;
	duplicates: number;
	skippedRows: SkippedRow[];
}

const BASE_PATH = "/import";

function buildImportFormData(file: File, config: ImportConfig): FormData {
	const formData = new FormData();
	formData.append("file", file);
	formData.append("config", JSON.stringify(config));
	return formData;
}

export const importApi = {
	preview: (file: File, config: ImportConfig) =>
		apiClient.postForm<ImportResult>(BASE_PATH, buildImportFormData(file, config)),
	persist: (file: File, config: ImportConfig) =>
		apiClient.postForm<PersistResult>(
			`${BASE_PATH}/persist`,
			buildImportFormData(file, config),
		),
};
