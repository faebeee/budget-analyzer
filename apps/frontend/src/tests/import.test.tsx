import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { readText } from "#/api/import";
import { type Args, renderApp } from "#/tests/app";

const row = (description: string, duplicate = false) => ({
	date: "2026-12-01",
	description,
	amount: -5,
	duplicate,
});

const COLUMNS = [
	"Date",
	"Datum",
	"Valuta",
	"Notification text",
	"Credit in CHF",
	"Debit in CHF",
];

const BANK = {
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

/** With a saved preset "Bank" that was used last. */
function withBankPreset() {
	localStorage.setItem(
		"import-saved-presets",
		JSON.stringify([{ name: "Bank", mapping: BANK }]),
	);
	localStorage.setItem("import-preset", "saved:bank");
}

async function renderImport(detection?: unknown) {
	const app = renderApp("/import", {
		import_detect: detection ?? { preset: null, config: null },
		// As if the header row was the one with index 6.
		import_columns: ({ headerRowIndex }: Args) =>
			headerRowIndex === 6 ? COLUMNS : [],
		import_preview: {
			transactions: [
				row("Known", true),
				row("Coffee"),
				row("Coffee"),
				row("Tea"),
			],
			skippedRows: [],
		},
		import_persist: { created: 1, duplicates: 1, skippedRows: [] },
	});
	await app.user.upload(
		await screen.findByLabelText(/Drop a CSV file/),
		new File(["csv"], "bank.csv", { type: "text/csv" }),
	);
	const preview = async () => {
		await app.user.click(
			screen.getByRole("button", { name: "Preview import" }),
		);
		await screen.findByRole("table");
	};
	const pickPreset = async (name: string) => {
		await app.user.click(screen.getByLabelText("Preset"));
		await app.user.click(await screen.findByRole("option", { name }));
	};
	const pickColumn = async (label: string, name: string) => {
		// Once the columns are read, the fields are lists.
		const field = await screen.findByRole("combobox", { name: label });
		await app.user.click(field);
		await app.user.click(await screen.findByRole("option", { name }));
	};
	return { ...app, preview, pickPreset, pickColumn };
}

describe("import", () => {
	beforeEach(withBankPreset);

	it("hides the columns for a preset and shows them for Custom", async () => {
		const { calls, preview, pickPreset } = await renderImport();
		expect(screen.queryByLabelText("Date column")).toBeNull();
		await preview();
		expect(calls("import_preview")[0].config).toEqual({
			delimiter: ";",
			headerRowIndex: 6,
			dateColumn: "Date",
			dateFormat: "dd.MM.yyyy",
			descriptionColumn: "Notification text",
			decimalSeparator: ".",
			creditColumn: "Credit in CHF",
			debitColumn: "Debit in CHF",
		});

		await pickPreset("Custom");
		// That preview was made with the other mapping.
		expect(screen.queryByRole("table")).toBeNull();
		screen.getByLabelText("Date column");
	});

	it("leaves out removed rows, by their position in the file", async () => {
		const { user, calls, preview } = await renderImport();
		await preview();
		const removeButtons = () =>
			screen.getAllByRole("button", { name: /^Remove “/ });
		// The already imported row can't be removed: it is skipped anyway.
		expect(removeButtons()).toHaveLength(3);

		await user.click(removeButtons()[1]);
		await user.click(removeButtons()[1]);
		expect(screen.queryByText("Tea")).toBeNull();
		await user.click(
			screen.getByRole("button", { name: "Import new transactions (1)" }),
		);
		await waitFor(() => expect(calls("import_persist")).toHaveLength(1));
		expect((calls("import_persist")[0] as Args).excluded).toEqual([2, 3]);
	});

	it("restores removed rows", async () => {
		const { user, preview } = await renderImport();
		await preview();
		await user.click(screen.getByRole("button", { name: /^Remove “Tea/ }));
		expect(screen.queryByText("Tea")).toBeNull();
		await user.click(
			screen.getByRole("button", { name: "Restore removed (1)" }),
		);
		screen.getByText("Tea");
	});

	it("edits a preset with the columns of the file", async () => {
		const { user, calls, preview, pickColumn } = await renderImport();
		await user.click(screen.getByRole("button", { name: "Edit preset" }));
		await pickColumn("Date column", "Valuta");
		await preview();
		await user.click(screen.getByRole("button", { name: "Save as preset…" }));
		await user.click(await screen.findByRole("button", { name: "Replace" }));
		await waitFor(() =>
			expect(screen.getByLabelText("Preset").textContent).toBe("Bank"),
		);
		// The fields are gone, but not the preview made with them.
		expect(screen.queryByLabelText("Date column")).toBeNull();
		screen.getByRole("table");
		await preview();
		expect(calls("import_preview")[1].config).toMatchObject({
			dateColumn: "Valuta",
		});
	});

	it("wants columns that are in the file", async () => {
		// The mapping of another bank, from before.
		localStorage.setItem("import-preset", "custom");
		localStorage.setItem(
			"import-mapping",
			JSON.stringify({ ...BANK, dateColumn: "Buchung" }),
		);
		const { user, calls, preview, pickColumn } = await renderImport();
		await screen.findByText("“Buchung” isn't in the header row.");
		const previewButton = screen.getByRole("button", {
			name: "Preview import",
		});
		await user.click(previewButton);
		await screen.findByText(/^Set a column for each field/);
		expect(calls("import_preview")).toEqual([]);

		await pickColumn("Date column", "Date");
		expect(screen.queryByText(/isn't in the header row/)).toBeNull();
		await preview();
		expect(calls("import_preview")).toHaveLength(1);
	});

	it("reads the columns again for another header row", async () => {
		const { user, calls } = await renderImport();
		await user.click(screen.getByRole("button", { name: "Edit preset" }));
		await screen.findByText("6 columns found in the header row.");
		const headerRow = screen.getByLabelText(/Header row/);
		await user.clear(headerRow);
		await user.type(headerRow, "2");
		await screen.findByText(/^Not enough columns found/);
		expect(calls("import_columns").at(-1)).toEqual({
			content: "csv",
			delimiter: ";",
			headerRowIndex: 2,
		});
		// Then the names can still be typed.
		expect(screen.getByLabelText("Date column").tagName).toBe("INPUT");
	});

	it("starts without presets, and saves the first one", async () => {
		localStorage.clear();
		const { user, calls, pickColumn } = await renderImport();
		expect(screen.queryByLabelText("Preset")).toBeNull();
		const saveButton = screen.getByRole("button", { name: "Save as preset…" });
		await user.click(saveButton);
		await screen.findByText(/^Set a column for each field/);

		const headerRow = screen.getByLabelText(/Header row/);
		await user.clear(headerRow);
		await user.type(headerRow, "6");
		await pickColumn("Date column", "Date");
		await pickColumn("Description column", "Notification text");
		await pickColumn("Amount column", "Credit in CHF");
		await user.click(saveButton);
		// The app's own entry has this name.
		const name = await screen.findByLabelText("Name");
		await user.type(name, "custom");
		expect(screen.getByRole("button", { name: "Save" })).toHaveProperty(
			"disabled",
			true,
		);
		await user.clear(name);
		await user.type(name, "UBS{Enter}");
		const select = await screen.findByLabelText("Preset");
		await waitFor(() => expect(select.textContent).toBe("UBS"));
		expect(calls("import_preview")).toEqual([]);
	});
});

describe("detecting how to read a file", () => {
	const detectedConfig = {
		delimiter: ",",
		headerRowIndex: 6,
		dateColumn: "Datum",
		dateFormat: "yyyy-MM-dd",
		descriptionColumn: "Notification text",
		amountColumn: "Credit in CHF",
		creditColumn: null,
		debitColumn: null,
		decimalSeparator: ",",
	};

	it("fills the fields when no preset fits", async () => {
		withBankPreset();
		const { calls, preview } = await renderImport({
			preset: null,
			config: detectedConfig,
		});
		await screen.findByText(/^The settings were read from the file/);
		// The preset was tried; the empty custom settings weren't.
		expect(calls("import_detect")[0].presets).toMatchObject([
			{ dateColumn: "Date" },
		]);
		expect(screen.getByLabelText("Preset").textContent).toBe("Custom");
		expect(screen.getByLabelText("Date format")).toHaveProperty(
			"value",
			"yyyy-MM-dd",
		);
		await preview();
		const { creditColumn, debitColumn, ...used } = detectedConfig;
		expect(calls("import_preview")[0].config).toEqual(used);
	});

	it("chooses the preset that fits, starting with the current one", async () => {
		localStorage.setItem(
			"import-saved-presets",
			JSON.stringify([
				{ name: "Bank", mapping: BANK },
				{ name: "UBS", mapping: { ...BANK, dateColumn: "Datum" } },
			]),
		);
		localStorage.setItem("import-preset", "saved:ubs");
		const { calls } = await renderImport({ preset: 1, config: null });
		await screen.findByText("Preset “Bank” fits this file.");
		expect(calls("import_detect")[0].presets).toMatchObject([
			{ dateColumn: "Datum" },
			{ dateColumn: "Date" },
		]);
		expect(screen.getByLabelText("Preset").textContent).toBe("Bank");
		expect(calls("import_preview")).toEqual([]);
	});

	it("says so when the settings are unclear, and changes nothing", async () => {
		withBankPreset();
		await renderImport();
		await screen.findByText(/couldn't be detected/);
		expect(screen.getByLabelText("Preset").textContent).toBe("Bank");
	});

	it("previews a dropped file right away, with the categories", async () => {
		const { calls } = renderApp("/categories", {
			import_detect: { preset: null, config: detectedConfig },
			import_columns: COLUMNS,
			import_preview: {
				transactions: [{ ...row("Migros"), categoryName: "Food" }],
				skippedRows: [],
			},
		});
		await screen.findByRole("heading", { name: "Categories" });
		const file = new File(["csv"], "bank.csv", { type: "text/csv" });
		fireEvent.drop(window, {
			dataTransfer: { types: ["Files"], files: [file] },
		});
		const table = within(await screen.findByRole("table"));
		table.getByText("Food");
		expect(calls("import_preview")).toHaveLength(1);
	});
});

describe("getting to the import", () => {
	it("has a button in the top bar, and no menu entry", async () => {
		const { user } = renderApp("/categories");
		await user.click(await screen.findByRole("button", { name: "More" }));
		await screen.findByRole("menuitem", { name: "Settings" });
		expect(screen.queryByRole("menuitem", { name: "Import" })).toBeNull();
		await user.keyboard("{Escape}");
		await user.click(await screen.findByRole("link", { name: "Import" }));
		await screen.findByLabelText(/Drop a CSV file/);
	});

	it("keeps a file dropped on the unlock screen until it is unlocked", async () => {
		let open = false;
		const status = () => ({
			open,
			demo: false,
			path: null,
			hasSavedPassword: false,
		});
		const { user, calls } = renderApp("/categories", {
			database_status: status,
			backup_if_due: null,
			list_recent_files: [
				{
					path: "/x/budget.sqlite",
					name: "budget.sqlite",
					exists: true,
					hasSavedPassword: false,
				},
			],
			open_database: () => {
				open = true;
				return { ...status(), backup: null };
			},
		});
		const recent = await screen.findByText("budget.sqlite");
		const file = new File(["csv"], "bank.csv", { type: "text/csv" });
		const drop = { dataTransfer: { types: ["Files"], files: [file] } };
		// Handled, or the window would open the file itself.
		expect(fireEvent.drop(window, drop)).toBe(false);
		await screen.findByText(/^“bank.csv” opens in the import as soon as/);
		expect(calls("import_detect")).toEqual([]);

		await user.click(recent);
		await user.type(screen.getByLabelText("Password"), "correct horse{Enter}");
		await screen.findByText("bank.csv");
		await waitFor(() => expect(calls("import_detect")).toHaveLength(1));
	});
});

describe("the encoding of a file", () => {
	const read = (bytes: number[]) =>
		readText(new File([new Uint8Array(bytes)], "bank.csv"));

	it("is UTF-8, UTF-16 or the one of Windows", async () => {
		expect(await read([0xef, 0xbb, 0xbf, 0x5a, 0xc3, 0xbc])).toBe("Zü");
		expect(await read([0x5a, 0xfc, 0x80])).toBe("Zü€");
		expect(await read([0xff, 0xfe, 0x5a, 0, 0xfc, 0])).toBe("Zü");
		expect(await read([])).toBe("");
	});
});

describe("import presets in the settings", () => {
	const names = () =>
		screen
			.getAllByRole("button", { name: /^Edit “/ })
			.map((button) => button.getAttribute("aria-label"));

	it("can be added", async () => {
		const { user } = renderApp("/settings/import-presets");
		await screen.findByText(/^No presets yet/);
		await user.click(screen.getByRole("button", { name: "Add preset…" }));
		const dialog = within(await screen.findByRole("dialog"));
		await user.type(dialog.getByLabelText("Name"), "UBS");
		await user.click(dialog.getByRole("button", { name: "Save" }));
		expect(dialog.getByRole("alert").textContent).toMatch(/^Set a column/);

		await user.type(dialog.getByLabelText("Date column"), "Datum");
		await user.type(dialog.getByLabelText("Description column"), "Text");
		await user.type(dialog.getByLabelText("Amount column"), "Betrag");
		await user.click(dialog.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(names()).toEqual(["Edit “UBS”"]);
		screen.getByText("Datum · Text · Betrag");
	});

	it("can be renamed and changed, and stay the last used one", async () => {
		withBankPreset();
		const { user } = renderApp("/settings/import-presets");
		await user.click(
			await screen.findByRole("button", { name: "Edit “Bank”" }),
		);
		const dialog = within(await screen.findByRole("dialog"));
		const name = dialog.getByLabelText("Name");
		await user.clear(name);
		await user.type(name, "PostFinance");
		await user.type(dialog.getByLabelText("Date column"), " 2");
		await user.click(dialog.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(names()).toEqual(["Edit “PostFinance”"]));
		screen.getByText(/^Date 2 · /);
		expect(localStorage.getItem("import-preset")).toBe("saved:postfinance");
	});

	it("can be deleted and restored", async () => {
		withBankPreset();
		const { user } = renderApp("/settings/import-presets");
		await user.click(
			await screen.findByRole("button", { name: "Delete “Bank”" }),
		);
		await screen.findByText(/^No presets yet/);
		await user.click(await screen.findByRole("button", { name: "Undo" }));
		expect(names()).toEqual(["Edit “Bank”"]);
	});
});
