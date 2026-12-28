/**
 * How the columns of a bank's CSV export map to transactions: a preset the
 * user saved, or a mapping set by hand ("custom"). Presets and the last
 * choice are kept on this device.
 */
import type { ImportConfig } from "#/api/import";

export type AmountMode = "single" | "creditDebit";

export interface Mapping {
	delimiter: string;
	headerRowIndex: string;
	dateColumn: string;
	dateFormat: string;
	descriptionColumn: string;
	amountMode: AmountMode;
	amountColumn: string;
	creditColumn: string;
	debitColumn: string;
	decimalSeparator: string;
}

export interface ImportPreset {
	id: string;
	name: string;
	mapping: Mapping;
}

/** What the fields start with. */
export const EMPTY_MAPPING: Mapping = {
	delimiter: ";",
	headerRowIndex: "0",
	dateColumn: "",
	dateFormat: "dd.MM.yyyy",
	descriptionColumn: "",
	amountMode: "single",
	amountColumn: "",
	creditColumn: "",
	debitColumn: "",
	decimalSeparator: ".",
};

/**
 * Version 0.7.0 came with this preset. Whoever used it last finds its
 * settings in the fields, to save them as a preset of their own.
 */
const FORMER_PRESET = "postfinance";
const FORMER_MAPPING: Mapping = {
	delimiter: ";",
	headerRowIndex: "6",
	dateColumn: "Date",
	dateFormat: "dd.MM.yyyy",
	descriptionColumn: "Notification text",
	amountMode: "creditDebit",
	amountColumn: "",
	creditColumn: "Credit in CHF",
	debitColumn: "Debit in CHF",
	decimalSeparator: ".",
};

export const CUSTOM_PRESET = "custom";

const PRESET_KEY = "import-preset";
/** The custom mapping. */
const MAPPING_KEY = "import-mapping";
const SAVED_PRESETS_KEY = "import-saved-presets";
export const MAX_PRESET_NAME_LENGTH = 50;

/** The columns a mapping uses. */
export function usedColumns(mapping: Mapping): string[] {
	return [
		mapping.dateColumn,
		mapping.descriptionColumn,
		...(mapping.amountMode === "single"
			? [mapping.amountColumn]
			: [mapping.creditColumn, mapping.debitColumn]),
	];
}

/** Whether a mapping names a column for everything it needs. */
export function hasAllColumns(mapping: Mapping): boolean {
	return usedColumns(mapping).every((name) => name.trim() !== "");
}

/** What the backend needs, or null if the header row is not a number. */
export function buildConfig(mapping: Mapping): ImportConfig | null {
	const headerRowIndex = Number(mapping.headerRowIndex);
	if (!Number.isInteger(headerRowIndex) || headerRowIndex < 0) return null;

	return {
		delimiter: mapping.delimiter,
		headerRowIndex,
		dateColumn: mapping.dateColumn,
		dateFormat: mapping.dateFormat,
		descriptionColumn: mapping.descriptionColumn,
		decimalSeparator: mapping.decimalSeparator,
		...(mapping.amountMode === "single"
			? { amountColumn: mapping.amountColumn }
			: {
					creditColumn: mapping.creditColumn,
					debitColumn: mapping.debitColumn,
				}),
	};
}

/** The opposite of `buildConfig`. */
export function mappingFromConfig(config: ImportConfig): Mapping {
	const given = Object.entries(config).filter(([, value]) => value != null);
	return readMapping({
		...Object.fromEntries(given),
		headerRowIndex: String(config.headerRowIndex ?? 0),
		amountMode: config.amountColumn ? "single" : "creditDebit",
	});
}

/** The same for names that only differ in case, so those replace each other. */
export function savedPresetId(name: string): string {
	return `saved:${name.trim().toLowerCase()}`;
}

const MAPPING_FIELDS = Object.keys(EMPTY_MAPPING) as (keyof Mapping)[];

/** A stored mapping; what is missing is as in an empty one. */
function readMapping(stored: unknown): Mapping {
	const fields: Record<string, string> = { ...EMPTY_MAPPING };
	if (stored && typeof stored === "object") {
		const values = stored as Record<string, unknown>;
		for (const key of MAPPING_FIELDS) {
			const value = values[key];
			if (typeof value === "string") fields[key] = value;
		}
	}
	return {
		...(fields as unknown as Mapping),
		amountMode: fields.amountMode === "single" ? "single" : "creditDebit",
	};
}

function readStored(key: string): unknown {
	try {
		return JSON.parse(localStorage.getItem(key) ?? "null");
	} catch {
		return null;
	}
}

/** The presets the user saved, by name. */
export function loadSavedPresets(): ImportPreset[] {
	const stored = readStored(SAVED_PRESETS_KEY);
	if (!Array.isArray(stored)) return [];
	return stored
		.filter((item) => typeof item?.name === "string" && item.name.trim())
		.map((item) => ({
			id: savedPresetId(item.name),
			name: item.name,
			mapping: readMapping(item.mapping),
		}));
}

/** Throws if the storage is unavailable. */
export function storeSavedPresets(presets: readonly ImportPreset[]) {
	localStorage.setItem(
		SAVED_PRESETS_KEY,
		JSON.stringify(presets.map(({ name, mapping }) => ({ name, mapping }))),
	);
}

/** Adds a preset in order of name, in place of one with the same name. */
export function withPreset(
	presets: readonly ImportPreset[],
	name: string,
	mapping: Mapping,
): ImportPreset[] {
	const id = savedPresetId(name);
	return [
		...presets.filter((preset) => preset.id !== id),
		{ id, name: name.trim(), mapping },
	].sort((a, b) => a.name.localeCompare(b.name));
}

function readChoice(): string | null {
	try {
		return localStorage.getItem(PRESET_KEY);
	} catch {
		return null;
	}
}

/** The last used preset, and the custom mapping to fill the fields with. */
export function loadImportChoice(): { preset: string; mapping: Mapping } {
	const choice = readChoice();
	const known = loadSavedPresets().some((preset) => preset.id === choice);
	return {
		preset: choice && known ? choice : CUSTOM_PRESET,
		mapping:
			choice === FORMER_PRESET
				? FORMER_MAPPING
				: readMapping(readStored(MAPPING_KEY)),
	};
}

export function saveImportChoice(preset: string, custom: Mapping) {
	try {
		localStorage.setItem(PRESET_KEY, preset);
		if (preset === CUSTOM_PRESET) {
			localStorage.setItem(MAPPING_KEY, JSON.stringify(custom));
		}
	} catch {
		// Storage unavailable: the choice is simply not remembered.
	}
}

/** Keeps a renamed preset the last used one, if it was. */
export function renameImportChoice(from: string, to: string) {
	if (readChoice() === from) localStorage.setItem(PRESET_KEY, to);
}
