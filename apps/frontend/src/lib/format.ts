/**
 * Currency label shown in front of amounts (e.g. "CHF"). Purely visual; set
 * from the user's settings by `SettingsGate` before the pages render.
 */
let currencyLabel = "";

export function setCurrencyLabel(label: string): void {
	currencyLabel = label.trim();
}

export function formatCurrency(amount: number): string {
	const value = amount.toFixed(2);
	return currencyLabel ? `${currencyLabel} ${value}` : value;
}

const wholeFormatter = new Intl.NumberFormat(undefined, {
	maximumFractionDigits: 0,
});

/** Rounded to whole units with grouping, for large headline figures. */
export function formatCurrencyRounded(amount: number): string {
	const value = wholeFormatter.format(Math.round(amount));
	return currencyLabel ? `${currencyLabel} ${value}` : value;
}
