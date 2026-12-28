import { describe, expect, it } from "vitest";
import {
	CUSTOM_PRESET,
	loadImportChoice,
	presetMapping,
	saveImportChoice,
} from "#/lib/import-presets";

const postfinance = presetMapping("postfinance");
if (!postfinance) throw new Error("The PostFinance preset is missing");

describe("import presets", () => {
	it("starts with PostFinance", () => {
		expect(loadImportChoice()).toEqual({
			preset: "postfinance",
			mapping: postfinance,
		});
	});

	it("remembers a custom mapping, also while a preset is used", () => {
		const custom = { ...postfinance, dateColumn: "Datum" };
		saveImportChoice(CUSTOM_PRESET, custom);
		expect(loadImportChoice()).toEqual({ preset: "custom", mapping: custom });

		saveImportChoice("postfinance", { ...custom, dateColumn: "Unsaved" });
		expect(loadImportChoice()).toEqual({
			preset: "postfinance",
			mapping: custom,
		});
	});

	it("keeps using a mapping saved before there were presets", () => {
		const save = (value: unknown) =>
			localStorage.setItem("import-mapping", JSON.stringify(value));
		save({ dateColumn: "Buchung" });
		expect(loadImportChoice()).toEqual({
			preset: "custom",
			mapping: { ...postfinance, dateColumn: "Buchung" },
		});
		save(postfinance);
		expect(loadImportChoice().preset).toBe("postfinance");
	});

	it("falls back to PostFinance for unreadable or unknown values", () => {
		localStorage.setItem("import-mapping", "{broken");
		localStorage.setItem("import-preset", "a-removed-bank");
		expect(loadImportChoice()).toEqual({
			preset: "postfinance",
			mapping: postfinance,
		});
	});
});
