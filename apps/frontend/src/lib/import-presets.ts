/**
 * How the columns of a bank's CSV export map to transactions: ready-made
 * presets, or the user's own ("custom") mapping. The choice is remembered on
 * this device after each preview.
 */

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
	/** The bank's name, the same in every language. */
	name: string;
	mapping: Mapping;
}

const POSTFINANCE: ImportPreset = {
	id: "postfinance",
	name: "PostFinance",
	mapping: {
		delimiter: ";",
		headerRowIndex: "6",
		dateColumn: "Date",
		dateFormat: "dd.MM.yyyy",
		descriptionColumn: "Notification text",
		amountMode: "creditDebit",
		amountColumn: "Amount",
		creditColumn: "Credit in CHF",
		debitColumn: "Debit in CHF",
		decimalSeparator: ".",
	},
};

/** Offered in this order; the first one is the default. */
export const IMPORT_PRESETS: readonly ImportPreset[] = [POSTFINANCE];

export const CUSTOM_PRESET = "custom";

const PRESET_KEY = "import-preset";
/** The custom mapping. */
const MAPPING_KEY = "import-mapping";

/** The preset's mapping, or null for the custom one. */
export function presetMapping(id: string): Mapping | null {
	return IMPORT_PRESETS.find((preset) => preset.id === id)?.mapping ?? null;
}

const MAPPING_FIELDS = Object.keys(POSTFINANCE.mapping) as (keyof Mapping)[];

function loadCustomMapping(): Mapping {
	try {
		const saved = JSON.parse(localStorage.getItem(MAPPING_KEY) ?? "null");
		if (saved && typeof saved === "object") {
			const fields: Record<string, string> = { ...POSTFINANCE.mapping };
			for (const key of MAPPING_FIELDS) {
				if (typeof saved[key] === "string") fields[key] = saved[key];
			}
			return {
				...(fields as unknown as Mapping),
				amountMode: fields.amountMode === "single" ? "single" : "creditDebit",
			};
		}
	} catch {
		// Unreadable: start from the default preset.
	}
	return POSTFINANCE.mapping;
}

function loadPreset(custom: Mapping): string {
	try {
		const saved = localStorage.getItem(PRESET_KEY);
		if (saved === CUSTOM_PRESET || (saved && presetMapping(saved))) {
			return saved;
		}
	} catch {
		// Storage unavailable: decide by the mapping.
	}
	// Before there were presets only the mapping was saved: keep using it,
	// unless it is what a preset does anyway.
	const same = IMPORT_PRESETS.find((preset) =>
		MAPPING_FIELDS.every((key) => preset.mapping[key] === custom[key]),
	);
	return same?.id ?? CUSTOM_PRESET;
}

/** The last used preset, and the custom mapping to fill the fields with. */
export function loadImportChoice(): { preset: string; mapping: Mapping } {
	const mapping = loadCustomMapping();
	return { preset: loadPreset(mapping), mapping };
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
