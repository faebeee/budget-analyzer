import { call } from "#/lib/api-client";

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
	/** Already in the database: importing skips it. */
	duplicate: boolean;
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

export const importApi = {
	/** The names in the header row. */
	columns: async (file: File, delimiter: string, headerRowIndex: number) =>
		call<string[]>("import_columns", {
			content: await file.text(),
			delimiter,
			headerRowIndex,
		}),
	preview: async (file: File, config: ImportConfig) =>
		call<ImportResult>("import_preview", {
			content: await file.text(),
			config,
		}),
	/** `excluded` holds the positions of previewed transactions to leave out. */
	persist: async (file: File, config: ImportConfig, excluded: number[]) =>
		call<PersistResult>("import_persist", {
			content: await file.text(),
			config,
			excluded,
		}),
};
