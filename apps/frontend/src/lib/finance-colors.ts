/**
 * Shared color palette for income, expense and net financial figures.
 *
 * These map to CSS custom properties defined in `styles.css` (`--income`,
 * `--expense`, `--net`), each with light/dark theme variants, and are
 * exposed as Tailwind utilities (`text-income`, `bg-expense/10`, ...) via
 * the `@theme inline` block. Use this module instead of hardcoding colors
 * (e.g. `emerald-600`, `red-600`) wherever income/expense/net values are
 * displayed, so the palette stays consistent and themeable across the app.
 */
export const financeColors = {
	income: "var(--income)",
	expense: "var(--expense)",
	net: "var(--net)",
} as const;

export type FinanceColorKey = keyof typeof financeColors;

export function netTextClassName(net: number): string {
	return net >= 0 ? "text-income" : "text-expense";
}

/**
 * Rotating palette for charts that need one color per category (an
 * unbounded, dynamic set), backed by the `--chart-1`..`--chart-5` CSS
 * custom properties defined in `styles.css`.
 */
export const categoryChartColors = [
	"var(--color-chart-1)",
	"var(--color-chart-2)",
	"var(--color-chart-3)",
	"var(--color-chart-4)",
	"var(--color-chart-5)",
] as const;

export function categoryChartColor(index: number): string {
	return categoryChartColors[index % categoryChartColors.length];
}
