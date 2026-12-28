import { act, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showReport } from "#/lib/problem-report";
import { category, renderApp, transaction } from "#/tests/app";

afterEach(() => {
	act(() => {
		showReport(null);
		toast.dismiss();
	});
});

const fail = (kind: string, detail?: string) => () => {
	throw { kind, message: "Rent 1500 in /Users/me", detail };
};

type App = ReturnType<typeof renderApp>;

const reportDialog = async () =>
	within(await screen.findByRole("dialog", { name: "Report a problem" }));

/** Continues to GitHub and returns the issue that is filled in there. */
async function submit({ user, calls }: App) {
	const dialog = await reportDialog();
	const button = dialog.getByRole("button", { name: "Continue on GitHub" });
	await waitFor(() => expect(button).toHaveProperty("disabled", false));
	await user.click(button);
	await waitFor(() => expect(calls("plugin:opener|open_url")).toHaveLength(1));
	const url = new URL(String(calls("plugin:opener|open_url")[0].url));
	expect(url.origin + url.pathname).toBe(
		"https://github.com/faebeee/budget-analyzer/issues/new",
	);
	return {
		title: url.searchParams.get("title"),
		body: url.searchParams.get("body") ?? "",
	};
}

describe("reporting a problem", () => {
	it("from the settings, with the shown details and a description", async () => {
		const app = renderApp("/settings/report");
		await app.user.click(
			await screen.findByRole("button", { name: "Report a problem…" }),
		);
		const dialog = await reportDialog();
		await dialog.findByText(/macOS \(aarch64\), web view 21\.1/);
		await app.user.type(dialog.getByRole("textbox"), "It is slow");
		expect(app.calls("plugin:opener|open_url")).toEqual([]);

		const { body } = await submit(app);
		expect(body).toContain("It is slow");
		expect(body).toContain("- App version: 1.2.3");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("keeps the dialog open when the browser can't be opened", async () => {
		const app = renderApp("/settings/report", {
			"plugin:opener|open_url": fail("other"),
		});
		await app.user.click(
			await screen.findByRole("button", { name: "Report a problem…" }),
		);
		await submit(app);
		const dialog = await reportDialog();
		expect((await dialog.findByRole("alert")).textContent).toContain(
			"Couldn't open the browser",
		);
	});

	it("from the notice of a failed change, over an open dialog", async () => {
		const food = category(1, "Food");
		const app = renderApp("/transactions?month=2026-12", {
			list_categories: [food],
			list_transactions: [transaction(1, "Migros", -8, food)],
			update_transaction: fail("database", "SQLite 13"),
		});
		await app.user.click(await screen.findByRole("button", { name: "Migros" }));
		await app.user.click(await screen.findByRole("button", { name: "Save" }));
		await app.user.click(await screen.findByRole("button", { name: "Report" }));

		const { title, body } = await submit(app);
		expect(title).toBe(
			"Error: database (SQLite 13) in update_transaction on /transactions",
		);
		expect(body).not.toMatch(/Rent|1500|Users|2026-12/);
		// What was being edited is still there.
		await screen.findByRole("dialog", { name: /Edit/ });
	});

	it("isn't offered for expected errors", async () => {
		const food = category(1, "Food");
		const app = renderApp("/transactions?month=2026-12", {
			list_categories: [food],
			list_transactions: [transaction(1, "Migros", -8, food)],
			update_transaction: fail("badRequest"),
		});
		await app.user.click(await screen.findByRole("button", { name: "Migros" }));
		await app.user.click(await screen.findByRole("button", { name: "Save" }));
		await screen.findByText("Rent 1500 in /Users/me");
		expect(screen.queryByRole("button", { name: "Report" })).toBeNull();
	});

	it("from a page that crashed, which can be tried again", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(console, "warn").mockImplementation(() => {});
		let broken = true;
		const app = renderApp("/categories", {
			// Not a list: rendering it throws.
			list_categories: () => (broken ? { Rent: 1500 } : []),
		});
		await app.user.click(
			await screen.findByRole("button", { name: "Report on GitHub" }),
		);
		const { title, body } = await submit(app);
		expect(title).toMatch(/^Page crash: TypeError on \/categories$/);
		expect(body).not.toMatch(/Rent|1500/);

		broken = false;
		await app.user.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByRole("heading", { name: "Categories" });
	});

	it("from a crash of the last run, once", async () => {
		const app = renderApp("/categories", {
			last_crash: { version: "1.0.0", location: "src/db.rs:10:5" },
		});
		await screen.findByText("Budget Analyzer ran into an internal error");
		expect(app.calls("clear_crash")).toEqual([]);
		await app.user.click(screen.getByRole("button", { name: "Report" }));
		expect(app.calls("clear_crash").length).toBeGreaterThan(0);
		const { title, body } = await submit(app);
		expect(title).toBe("Crash in src/db.rs:10:5");
		expect(body).toContain("- App version: 1.0.0");
	});
});
