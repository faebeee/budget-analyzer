import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type Args, category, renderApp, transaction } from "#/tests/app";

const food = category(1, "Food");
const other = category(2, "Other");
const transactions = [
	transaction(1, "Migros 77", -8, food),
	transaction(2, "Migros 78", -4, food),
	transaction(3, "Bakery", -3, food),
];

function renderPage(url: string) {
	return renderApp(url, {
		list_categories: [food, other],
		list_transactions: ({ month }: Args) =>
			month === "2026-12" ? transactions : [],
		search_transactions: {
			transactions,
			total: 3,
			moneyOut: 15,
			moneyIn: 0,
		},
		monthly_analytics: {
			month: "2026-12",
			categories: [{ ...food, spent: 15 }],
			totals: { income: 0, expense: 15, net: -15 },
			yearlyContributions: [],
		},
		yearly_analytics: { year: "2026", months: [], categories: [] },
		update_transaction: transactions[0],
	});
}

const rowOf = async (name: string) => {
	const button = await screen.findByRole("button", { name });
	const row = button.closest("tr");
	if (!row) throw new Error(`No row for ${name}`);
	return within(row);
};
const description = () =>
	screen.findByLabelText<HTMLInputElement>("Description");

describe.each([
	["the overview", "/transactions?month=2026-12"],
	["the search results", "/search?q=x"],
])("a transaction row in %s", (_, url) => {
	it("opens the edit dialog and can remove the category", async () => {
		const { user, calls } = renderPage(url);
		const row = await rowOf("Migros 77");
		await user.click(row.getByText("CHF -8.00"));
		expect((await description()).value).toBe("Migros 77");

		const dialog = within(screen.getByRole("dialog"));
		await user.click(dialog.getByLabelText("Category"));
		await user.click(
			await screen.findByRole("option", { name: "No category" }),
		);
		await user.click(dialog.getByRole("button", { name: "Save" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(calls("update_transaction")).toEqual([
			{
				id: 1,
				input: {
					date: "2026-12-10",
					description: "Migros 77",
					amount: -8,
					categoryId: null,
					isYearly: false,
				},
			},
		]);
	});

	it("leaves the category select to itself", async () => {
		const { user, calls } = renderPage(url);
		const row = await rowOf("Migros 77");
		await user.click(row.getByRole("combobox"));
		await user.click(await screen.findByRole("option", { name: "Other" }));
		await waitFor(() =>
			expect(calls("update_transaction")).toEqual([
				{ id: 1, input: { categoryId: 2 } },
			]),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("the merchants of a category", () => {
	it("open a single visit, and unfold several first", async () => {
		const { user } = renderPage("/category/1?month=2026-12");
		const single = await rowOf("Bakery");
		await user.click(single.getByText("CHF 3.00"));
		expect((await description()).value).toBe("Bakery");
		await user.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

		const several = await rowOf("Migros 77");
		await user.click(several.getByText("CHF 12.00"));
		expect(screen.queryByRole("dialog")).toBeNull();
		const visit = await rowOf("Migros 78");
		await user.click(visit.getByText("CHF 4.00"));
		expect((await description()).value).toBe("Migros 78");
	});
});
