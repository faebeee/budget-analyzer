import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onTestFinished } from "vitest";
import type { Category } from "#/api/categories";
import type { Transaction } from "#/api/transactions";
import { getRouter } from "#/router";

export type Args = Record<string, unknown>;
type Answer = unknown | ((args: Args) => unknown);

export function category(id: number, name: string): Category {
	return {
		id,
		name,
		monthlyLimit: 100,
		type: "expense",
		description: "",
		createdAt: "",
		updatedAt: "",
	};
}

export function transaction(
	id: number,
	description: string,
	amount: number,
	inCategory: Category | null,
): Transaction {
	return {
		id,
		date: "2026-12-10T00:00:00",
		description,
		amount,
		category: inCategory,
		isYearly: false,
		createdAt: "",
		updatedAt: "",
	};
}

const DEFAULTS: Record<string, Answer> = {
	// The demo: an open database without automatic backups.
	database_status: {
		open: true,
		demo: true,
		path: null,
		hasSavedPassword: false,
	},
	get_settings: { currency: "CHF" },
	list_recent_files: [],
	list_categories: [],
	list_category_rules: [],
	import_detect: { preset: null, config: null },
	list_transactions: [],
	list_transaction_months: ["2026-12"],
	list_transaction_years: ["2026"],
	suggest_category: null,
	month_insights: {
		month: "2026-12",
		previousMonth: "2026-11",
		daysInMonth: 31,
		referenceDay: 31,
		daily: [],
		previousDaily: [],
		recurring: [],
		spikes: [],
		duplicates: [],
		forecast: null,
	},
	last_crash: null,
	clear_crash: null,
	system_info: {
		version: "1.2.3",
		os: "macos",
		arch: "aarch64",
		webview: "21.1",
	},
};

/**
 * Renders the whole app at `url` with a simulated backend. `answers` maps
 * command names to results, or to functions of the arguments that may throw
 * `{ kind, message }`. `calls(command)` lists what a command was called with.
 */
export function renderApp(url: string, answers: Record<string, Answer> = {}) {
	const all: Record<string, Answer> = { ...DEFAULTS, ...answers };
	const log: { command: string; args: Args }[] = [];
	mockWindows("main");
	mockIPC((command, payload) => {
		const args = (payload ?? {}) as Args;
		log.push({ command, args });
		if (command.startsWith("plugin:") && !(command in all)) return null;
		if (!(command in all)) {
			throw { kind: "other", message: `Unexpected command ${command}` };
		}
		const answer = all[command];
		return typeof answer === "function" ? answer(args) : answer;
	});

	window.history.replaceState(null, "", url);
	const router = getRouter();
	const { queryClient } = router.options.context;
	// Or failed requests would be retried, and reported, during later tests.
	onTestFinished(() => queryClient.clear());
	render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	return {
		user: userEvent.setup(),
		calls: (command: string) =>
			log.filter((call) => call.command === command).map((call) => call.args),
	};
}
