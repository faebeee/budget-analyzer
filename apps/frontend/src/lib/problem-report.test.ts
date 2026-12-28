import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "#/lib/api-client";
import {
	issueUrl,
	isUnexpected,
	problemFromCrash,
	problemFromError,
	reportDetails,
	USER_PROBLEM,
} from "#/lib/problem-report";

const system = {
	version: "1.2.3",
	os: "windows",
	arch: "x86_64",
	webview: "140.0",
};
const PRIVATE = /Rent|1500|Users|budget\.sqlite|secret/;

beforeEach(() => {
	window.history.replaceState(null, "", "/category/42?month=2026-12&q=secret");
});

describe("a report of an error", () => {
	it("says what failed and where, but not the message", () => {
		const problem = problemFromError(
			new ApiError("database", "Rent 1500 in /Users/me/budget.sqlite", {
				detail: "SQLite 11",
				command: "monthly_analytics",
			}),
		);
		const details = reportDetails(problem, system);
		expect(details).toContain(
			"- App version: 1.2.3\n" +
				"- System: Windows (x86_64), web view 140.0\n" +
				"- Error: database (SQLite 11) in monthly_analytics\n" +
				"- Page: /category/:id",
		);
		const url = decodeURIComponent(issueUrl(problem, details, ""));
		expect(url).not.toMatch(PRIVATE);
		expect(url).not.toContain("42");
	});

	it.each([
		[
			"WebKit",
			"render@tauri://localhost/assets/index-Ab1.js:10:2345\n" +
				"@tauri://localhost/assets/page-Cd2.js:3:4",
		],
		[
			"Chromium",
			"TypeError: Rent /assets/secret.js:1:2\n" +
				"    at render (http://tauri.localhost/assets/index-Ab1.js:10:2345)\n" +
				"    at http://tauri.localhost/assets/page-Cd2.js:3:4",
		],
	])("keeps only the code locations of a %s stack", (_, stack) => {
		const error = new TypeError("Rent /assets/secret.js:1:2");
		error.stack = stack;
		const problem = problemFromError(error);
		expect(problem.location).toEqual([
			"assets/index-Ab1.js:10:2345",
			"assets/page-Cd2.js:3:4",
		]);
		expect(problem.error).toBe("TypeError");
	});

	it("doesn't trust names or thrown values", () => {
		const named = new Error("x");
		named.name = "Rent 1500";
		for (const error of [named, "Rent 1500", { Rent: 1500 }, null]) {
			const problem = problemFromError(error);
			expect(problem.error).toBe("Unknown error");
			expect(JSON.stringify(problem)).not.toMatch(PRIVATE);
		}
	});
});

it("names the version that crashed, not the one it was updated to", () => {
	const problem = problemFromCrash({
		version: "1.0.0",
		location: "src/db.rs:1:2",
	});
	const details = reportDetails(problem, system);
	expect(details).toContain("- App version: 1.0.0");
	expect(details).toContain("  - src/db.rs:1:2");
});

it("shortens a description too long for an address", () => {
	const url = issueUrl(USER_PROBLEM, "details", "🙂".repeat(1500));
	expect(url.length).toBeLessThanOrEqual(7500);
	const body = new URL(url).searchParams.get("body");
	expect(body).toContain("🙂🙂");
	expect(body).not.toContain("\uFFFD");
	expect(body).toContain("details");
});

it("offers reports only for what the user can't solve", () => {
	const kinds = (["wrongPassword", "badRequest", "locked", "postgres"] as const)
		.map((kind) => new ApiError(kind, ""))
		.filter(isUnexpected);
	expect(kinds).toEqual([]);
	expect(isUnexpected(new ApiError("io", ""))).toBe(true);
	expect(isUnexpected(new TypeError())).toBe(true);
});
