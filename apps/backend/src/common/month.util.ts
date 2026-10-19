/** Returns the current month as a "YYYY-MM" string. */
export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Returns the current year as a "YYYY" string. */
export function currentYear(): string {
  return String(new Date().getFullYear());
}

/** Returns the inclusive start/end bounds of a "YYYY-MM" month string. */
export function monthBounds(month: string): { start: Date; end: Date } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const start = new Date(year, monthIndex, 1, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);
  return { start, end };
}

/** Returns the inclusive start/end bounds of a "YYYY" year string. */
export function yearBounds(year: string): { start: Date; end: Date } {
  const yearNumber = Number(year);
  const start = new Date(yearNumber, 0, 1, 0, 0, 0, 0);
  const end = new Date(yearNumber, 11, 31, 23, 59, 59, 999);
  return { start, end };
}

/**
 * The number of months a yearly transaction's amount is spread across when
 * amortized into monthly/yearly budgets.
 */
export const YEARLY_PRORATION_MONTHS = 12;

/**
 * Returns the monthly share of a yearly transaction's amount, amortized
 * evenly across the calendar year (Jan-Dec) in which it was recorded.
 */
export function proratedMonthlyAmount(amount: number): number {
  return amount / YEARLY_PRORATION_MONTHS;
}
