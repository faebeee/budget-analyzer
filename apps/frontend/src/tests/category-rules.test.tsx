import { onlineManager } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, it, onTestFinished } from "vitest";
import type { CategoryRule, CategoryRuleInput } from "#/api/category-rules";
import { type Args, category, renderApp } from "#/tests/app";

const CATEGORIES = [category(1, "Food"), category(2, "Travel")];

function renderRules(initial: CategoryRule[]) {
	let rules = initial;
	const build = (id: number, { text, categoryId }: CategoryRuleInput) => ({
		id,
		text,
		categoryId,
		categoryName: CATEGORIES[categoryId - 1].name,
		pending: 0,
	});
	return renderApp("/settings/category-rules", {
		list_categories: CATEGORIES,
		list_category_rules: () => rules,
		create_category_rule: ({ input }: Args) => {
			const rule = build(9, input as CategoryRuleInput);
			rules = [...rules, rule];
			return rule;
		},
		update_category_rule: ({ id, input }: Args) => {
			const rule = build(id as number, input as CategoryRuleInput);
			rules = rules.map((old) => (old.id === id ? rule : old));
			return rule;
		},
		delete_category_rule: ({ id }: Args) => {
			rules = rules.filter((rule) => rule.id !== id);
			return null;
		},
		apply_category_rules: () => {
			rules = rules.map((rule) => ({ ...rule, pending: 0 }));
			return 3;
		},
	});
}

const migros: CategoryRule = {
	id: 5,
	text: "Migros",
	categoryId: 1,
	categoryName: "Food",
	pending: 3,
};

it("adds a rule, but not twice for the same text", async () => {
	const { user, calls } = renderRules([migros]);
	await user.click(await screen.findByRole("button", { name: "Add rule…" }));
	const dialog = within(await screen.findByRole("dialog"));
	const save = dialog.getByRole("button", { name: "Save" });
	const text = dialog.getByLabelText("Description contains");
	await user.click(dialog.getByLabelText("Category"));
	await user.click(await screen.findByRole("option", { name: "Travel" }));
	await user.type(text, " MIGROS ");
	dialog.getByText("There is already a rule for this text.");
	expect(save).toHaveProperty("disabled", true);

	await user.clear(text);
	await user.type(text, "SBB{Enter}");
	await screen.findByRole("button", { name: "Edit “SBB”" });
	expect(calls("create_category_rule")).toEqual([
		{ input: { text: "SBB", categoryId: 2 } },
	]);
	expect(screen.queryByRole("dialog")).toBeNull();
});

it("changes, deletes and restores a rule", async () => {
	const { user, calls } = renderRules([migros]);
	await user.click(
		await screen.findByRole("button", { name: "Edit “Migros”" }),
	);
	const dialog = within(await screen.findByRole("dialog"));
	await user.type(dialog.getByLabelText("Description contains"), " Bern");
	await user.click(dialog.getByRole("button", { name: "Save" }));
	await user.click(
		await screen.findByRole("button", { name: "Delete “Migros Bern”" }),
	);
	await screen.findByText(/^No rules yet/);
	await user.click(await screen.findByRole("button", { name: "Undo" }));
	await screen.findByRole("button", { name: "Edit “Migros Bern”" });
	expect(calls("create_category_rule")).toEqual([
		{ input: { text: "Migros Bern", categoryId: 1 } },
	]);
});

it("applies the rules to existing transactions on request", async () => {
	const { user, calls } = renderRules([migros]);
	const name = "Apply to uncategorized transactions (3)";
	await user.click(await screen.findByRole("button", { name }));
	await screen.findByText("Transactions categorized: 3.");
	expect(calls("apply_category_rules")).toHaveLength(1);
	await waitFor(() =>
		expect(screen.queryByRole("button", { name })).toBeNull(),
	);
});

it("works without an internet connection", async () => {
	onlineManager.setOnline(false);
	onTestFinished(() => onlineManager.setOnline(true));
	const { user } = renderRules([migros]);
	await user.click(
		await screen.findByRole("button", { name: "Delete “Migros”" }),
	);
	await screen.findByText(/^No rules yet/);
});
