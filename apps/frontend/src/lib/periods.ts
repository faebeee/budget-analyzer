/** The current month as `YYYY-MM`. */
export function currentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** The current year as `YYYY`. */
export function currentYear(): string {
	return String(new Date().getFullYear());
}

function monthDate(month: string): Date {
	const [year, monthNumber] = month.split("-").map(Number);
	return new Date(year, monthNumber - 1, 1);
}

/** `2026-12` → "December 2026" in the user's locale. */
export function formatMonthLabel(month: string): string {
	return new Intl.DateTimeFormat(undefined, {
		month: "long",
		year: "numeric",
	}).format(monthDate(month));
}

/** `2026-12` → "Dec" in the user's locale. */
export function formatShortMonth(month: string): string {
	return new Intl.DateTimeFormat(undefined, { month: "short" }).format(
		monthDate(month),
	);
}
