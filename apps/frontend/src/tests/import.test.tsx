import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type Args, renderApp } from "#/tests/app";

const row = (description: string, duplicate = false) => ({
	date: "2026-12-01",
	description,
	amount: -5,
	duplicate,
});

async function renderImport() {
	const app = renderApp("/import", {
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
	return { ...app, preview, pickPreset };
}

describe("import", () => {
	it("hides the columns for a preset and shows them for Custom", async () => {
		const { user, calls, preview, pickPreset } = await renderImport();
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
		const column = screen.getByLabelText("Date column");
		await user.clear(column);
		await user.type(column, "Datum");
		await preview();
		expect(calls("import_preview")[1].config).toMatchObject({
			dateColumn: "Datum",
		});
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
});
