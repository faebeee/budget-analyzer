import { screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { renderApp } from "#/tests/app";

it("shows each section of the settings on its own page", async () => {
	const { user } = renderApp("/settings");
	const sidebar = within(
		await screen.findByRole("navigation", { name: "Settings" }),
	);
	const current = () =>
		sidebar
			.getAllByRole("link")
			.filter((link) => link.getAttribute("aria-current") === "page")
			.map((link) => link.textContent);
	// The first section opens by itself.
	await waitFor(() => expect(current()).toEqual(["Appearance"]));
	await screen.findByText("Theme");

	for (const [section, content] of [
		["Currency", "Currency label"],
		["Category rules", /^No rules yet/],
		["Import presets", "Add preset…"],
		["Database", "No database file in the demo"],
		["Updates", "Check for updates automatically"],
		["Report a problem", "Report a problem…"],
	] as const) {
		await user.click(sidebar.getByRole("link", { name: section }));
		await screen.findByText(content);
		expect(current()).toEqual([section]);
		expect(screen.queryByText("Theme")).toBeNull();
	}
});
