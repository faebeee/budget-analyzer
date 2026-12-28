import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type Args, renderApp } from "#/tests/app";

/** A database file that is locked and from an older version of the app. */
function renderLocked({
	hasSavedPassword = false,
	backupFails = false,
}: {
	hasSavedPassword?: boolean;
	backupFails?: boolean;
} = {}) {
	let open = false;
	const status = () => ({
		open,
		demo: open,
		path: null,
		hasSavedPassword,
	});
	const app = renderApp("/categories", {
		database_status: status,
		list_recent_files: [
			{
				path: "/x/budget.sqlite",
				name: "budget.sqlite",
				exists: true,
				hasSavedPassword,
			},
		],
		locate_backup_folder: "/x/backups",
		open_database: ({ input }: Args) => {
			const { password, migrate } = input as Record<string, unknown>;
			if (password === "wrong") {
				throw { kind: "wrongPassword", message: "Wrong password" };
			}
			if (!migrate) throw { kind: "migrationRequired", message: "Update" };
			if (backupFails && migrate === "backup") {
				throw { kind: "io", message: "disk full" };
			}
			open = true;
			return status();
		},
	});
	const attempts = () =>
		app
			.calls("open_database")
			.map(({ input }) => input as Record<string, unknown>);
	return { ...app, attempts };
}

const isUnlocked = () => screen.findByRole("heading", { name: "Categories" });

describe("updating an older database", () => {
	it("asks first, and backs up when told to", async () => {
		const { user, attempts } = renderLocked({ hasSavedPassword: true });
		const dialog = await screen.findByRole("dialog");
		expect(attempts()).toHaveLength(1);
		expect(attempts()[0].migrate).toBeUndefined();
		await within(dialog).findByText("/x/backups");

		await user.click(
			within(dialog).getByRole("button", { name: "Back up and update" }),
		);
		await isUnlocked();
		expect(attempts()[1]).toMatchObject({ password: null, migrate: "backup" });
	});

	it("leaves the file alone when cancelled", async () => {
		const { user, attempts } = renderLocked({ hasSavedPassword: true });
		await screen.findByRole("dialog");
		await user.click(screen.getByRole("button", { name: "Cancel" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(attempts()).toHaveLength(1);
	});

	it("doesn't update when the backup fails, unless told to skip it", async () => {
		const { user, attempts } = renderLocked({ backupFails: true });
		await user.click(await screen.findByText("budget.sqlite"));
		await user.type(screen.getByLabelText("Password"), "correct horse{Enter}");
		await user.click(
			await screen.findByRole("button", { name: "Back up and update" }),
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"disk full",
		);

		await user.click(
			screen.getByRole("button", { name: "Update without backup" }),
		);
		await isUnlocked();
		expect(attempts().at(-1)).toMatchObject({
			password: "correct horse",
			migrate: "skipBackup",
		});
	});

	it("reports a wrong password without offering the update", async () => {
		const { user } = renderLocked();
		await user.click(await screen.findByText("budget.sqlite"));
		await user.type(screen.getByLabelText("Password"), "wrong{Enter}");
		await screen.findByText(/^Wrong password/);
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});
