import { describe, expect, it } from "vitest";
import {
	buildConfig,
	EMPTY_MAPPING,
	hasAllColumns,
	loadImportChoice,
	loadSavedPresets,
	renameImportChoice,
	saveImportChoice,
	storeSavedPresets,
	withPreset,
} from "#/lib/import-presets";

const mapping = {
	...EMPTY_MAPPING,
	dateColumn: "Datum",
	descriptionColumn: "Text",
	amountColumn: "Betrag",
};

describe("the last choice", () => {
	it("is an empty mapping at first, without any presets", () => {
		expect(loadSavedPresets()).toEqual([]);
		expect(loadImportChoice()).toEqual({
			preset: "custom",
			mapping: EMPTY_MAPPING,
		});
	});

	it("remembers a custom mapping, also while a preset is used", () => {
		saveImportChoice("custom", mapping);
		expect(loadImportChoice()).toEqual({ preset: "custom", mapping });

		const [preset] = withPreset([], "UBS", EMPTY_MAPPING);
		storeSavedPresets([preset]);
		saveImportChoice(preset.id, EMPTY_MAPPING);
		expect(loadImportChoice()).toEqual({ preset: preset.id, mapping });
	});

	it("follows a preset that is renamed, and ends when it is deleted", () => {
		const [ubs] = withPreset([], "UBS", mapping);
		const [bank] = withPreset([], "My bank", mapping);
		saveImportChoice(ubs.id, mapping);
		renameImportChoice(ubs.id, bank.id);
		storeSavedPresets([bank]);
		expect(loadImportChoice().preset).toBe(bank.id);
		storeSavedPresets([]);
		expect(loadImportChoice().preset).toBe("custom");
	});

	it("keeps the settings of the preset that came with 0.7.0", () => {
		localStorage.setItem("import-preset", "postfinance");
		const choice = loadImportChoice();
		expect(choice.preset).toBe("custom");
		expect(choice.mapping).toMatchObject({
			headerRowIndex: "6",
			descriptionColumn: "Notification text",
		});
		expect(hasAllColumns(choice.mapping)).toBe(true);
		expect(loadSavedPresets()).toEqual([]);
	});

	it("survives unreadable values", () => {
		localStorage.setItem("import-mapping", "{broken");
		localStorage.setItem("import-preset", "saved:gone");
		expect(loadImportChoice()).toEqual({
			preset: "custom",
			mapping: EMPTY_MAPPING,
		});
	});
});

describe("saved presets", () => {
	it("are kept in order of name", () => {
		const presets = withPreset(withPreset([], "UBS", mapping), " Raiffeisen ", {
			...mapping,
			delimiter: ",",
		});
		storeSavedPresets(presets);
		expect(loadSavedPresets()).toEqual(presets);
		expect(presets.map((preset) => preset.name)).toEqual(["Raiffeisen", "UBS"]);
	});

	it("replace one whose name differs only in case", () => {
		const presets = withPreset(
			withPreset([], "ubs", EMPTY_MAPPING),
			"UBS",
			mapping,
		);
		expect(presets).toHaveLength(1);
		expect(presets[0]).toMatchObject({ name: "UBS", mapping });
	});

	it("survive unreadable entries", () => {
		localStorage.setItem("import-saved-presets", "{broken");
		expect(loadSavedPresets()).toEqual([]);
		localStorage.setItem(
			"import-saved-presets",
			JSON.stringify([null, 1, { name: " " }, { name: "UBS", mapping: 3 }]),
		);
		expect(loadSavedPresets()).toMatchObject([
			{ name: "UBS", mapping: EMPTY_MAPPING },
		]);
	});
});

describe("a mapping", () => {
	it("needs the columns of its way to state amounts", () => {
		expect(hasAllColumns(EMPTY_MAPPING)).toBe(false);
		expect(hasAllColumns(mapping)).toBe(true);
		const split = { ...mapping, amountMode: "creditDebit" as const };
		expect(hasAllColumns(split)).toBe(false);
		expect(
			hasAllColumns({ ...split, creditColumn: "In", debitColumn: "Out" }),
		).toBe(true);
	});

	it("needs a valid header row", () => {
		expect(buildConfig(mapping)?.headerRowIndex).toBe(0);
		for (const headerRowIndex of ["-1", "1.5", "x"]) {
			expect(buildConfig({ ...mapping, headerRowIndex })).toBeNull();
		}
	});
});
