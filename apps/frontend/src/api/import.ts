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
	/** The category a rule gives it when it is imported. */
	categoryName: string | null;
}

/** How a file can be read, if that is clear. */
export interface Detection {
	/** The position of the given preset that fits. */
	preset: number | null;
	/** If none fits: the settings read from the file. */
	config: ImportConfig | null;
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

/** Banks export UTF-8 or, from older systems, the Windows encoding. */
export async function readText(file: File): Promise<string> {
	const bytes = await file.arrayBuffer();
	const [first, second] = new Uint8Array(bytes);
	if (first === 0xff && second === 0xfe) {
		return new TextDecoder("utf-16le").decode(bytes);
	}
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder("windows-1252").decode(bytes);
	}
}

export const importApi = {
	/** `presets` come in the order in which they are preferred. */
	detect: async (file: File, presets: ImportConfig[]) =>
		call<Detection>("import_detect", {
			content: await readText(file),
			presets,
		}),
	/** The names in the header row. */
	columns: async (file: File, delimiter: string, headerRowIndex: number) =>
		call<string[]>("import_columns", {
			content: await readText(file),
			delimiter,
			headerRowIndex,
		}),
	preview: async (file: File, config: ImportConfig) =>
		call<ImportResult>("import_preview", {
			content: await readText(file),
			config,
		}),
	/** `excluded` holds the positions of previewed transactions to leave out. */
	persist: async (file: File, config: ImportConfig, excluded: number[]) =>
		call<PersistResult>("import_persist", {
			content: await readText(file),
			config,
			excluded,
		}),
};
