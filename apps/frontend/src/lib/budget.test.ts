import { describe, expect, it } from "vitest";
import { budgetState, FILL_COLOR } from "#/lib/budget";

describe("budgetState", () => {
	it.each([
		[0, 100, "available"],
		[99.99, 100, "available"],
		[100, 100, "met"],
		[100.01, 100, "over"],
		[110, 100, "over"],
		[110.01, 100, "exceeded"],
		[500, 100, "exceeded"],
		[0, 0, "none"],
		[5, 0, "unlimited"],
	])("%d spent of %d is %s", (spent, limit, state) => {
		expect(budgetState(spent, limit)).toBe(state);
	});

	it("ignores rounding errors of summed amounts", () => {
		expect(0.1 + 0.2).not.toBe(0.3);
		expect(budgetState(0.1 + 0.2, 0.3)).toBe("met");
	});

	it("has a color of its own for each state with a limit", () => {
		expect(FILL_COLOR.available).toBe("var(--budget-available)");
		expect(FILL_COLOR.met).toBe("var(--budget-met)");
		expect(FILL_COLOR.over).toBe("var(--budget-over)");
		expect(FILL_COLOR.exceeded).toBe("var(--budget-exceeded)");
	});
});
