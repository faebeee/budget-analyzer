import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	isCommandId,
	matchShortcut,
	runCommand,
	setCommandHandler,
} from "#/lib/commands";
import {
	formatCurrency,
	formatCurrencyRounded,
	setCurrencyLabel,
} from "#/lib/format";
import { currentMonth, currentYear } from "#/lib/periods";

describe("format", () => {
	afterEach(() => setCurrencyLabel(""));

	it("puts the currency label in front, if there is one", () => {
		expect(formatCurrency(-4.5)).toBe("-4.50");
		setCurrencyLabel(" CHF ");
		expect(formatCurrency(12345.678)).toBe("CHF 12345.68");
		expect(formatCurrencyRounded(99.5)).toBe("CHF 100");
	});
});

describe("periods", () => {
	afterEach(() => vi.useRealTimers());

	it("uses the local date", () => {
		vi.useFakeTimers();
		// Already the new year in Zurich.
		vi.setSystemTime(new Date("2026-12-31T23:30:00Z"));
		expect(currentMonth()).toBe("2027-01");
		expect(currentYear()).toBe("2027");
	});
});

describe("shortcuts", () => {
	const press = (init: KeyboardEventInit) =>
		matchShortcut(new KeyboardEvent("keydown", { ctrlKey: true, ...init }))
			?.command;

	it("matches letters by key and symbols by character", () => {
		expect(press({ key: "k", code: "KeyK" })).toBe("command-menu");
		expect(press({ key: "k", code: "KeyK", ctrlKey: false })).toBeUndefined();
		expect(press({ key: "k", code: "KeyK", altKey: true })).toBeUndefined();
		// "/" is Shift+7 on a Swiss keyboard, and must not count as a digit.
		expect(press({ key: "/", code: "Slash", shiftKey: true })).toBe(
			"shortcuts",
		);
	});

	it("needs Shift only where the shortcut has it", () => {
		expect(press({ key: "B", code: "KeyB", shiftKey: true })).toBe("backup");
		expect(press({ key: "b", code: "KeyB" })).toBeUndefined();
		expect(press({ key: "K", code: "KeyK", shiftKey: true })).toBeUndefined();
	});

	it("knows its commands", () => {
		expect(isCommandId("go-goals")).toBe(true);
		expect(isCommandId("format-disk")).toBe(false);
	});
});

describe("runCommand", () => {
	beforeEach(() => setCommandHandler(null));

	it("drops a second delivery of the same key press", () => {
		const handler = vi.fn();
		setCommandHandler(handler);
		for (const [time, command] of [
			[10_000, "search"],
			[10_100, "search"],
			[10_200, "lock"],
			[11_000, "lock"],
		] as const) {
			vi.spyOn(performance, "now").mockReturnValue(time);
			runCommand(command);
		}
		expect(handler.mock.calls.flat()).toEqual(["search", "lock", "lock"]);
	});
});
