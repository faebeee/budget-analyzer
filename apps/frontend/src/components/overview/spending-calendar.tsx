import type { CSSProperties } from "react";
import { formatCurrency } from "#/lib/format";
import { m } from "#/paraglide/messages";

/** Fill for each spending level, from nothing to the busiest days. */
const LEVELS = [
	"var(--track)",
	"color-mix(in oklab, var(--primary) 28%, var(--track))",
	"color-mix(in oklab, var(--primary) 52%, var(--track))",
	"color-mix(in oklab, var(--primary) 76%, var(--track))",
	"var(--primary)",
];

function weekdayLabels(): string[] {
	const format = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
	// 2024-01-01 was a Monday.
	return Array.from({ length: 7 }, (_, i) =>
		format.format(new Date(2024, 0, 1 + i)),
	);
}

/** Level 0–4 by where a day sits among this month's spending days. */
function levelOf(value: number, sorted: number[]): number {
	if (value <= 0 || sorted.length === 0) return 0;
	const rank = sorted.findIndex((v) => v >= value) / sorted.length;
	return Math.min(4, 1 + Math.floor(rank * 4));
}

/**
 * A month as a Monday-first calendar, each day tinted by how much was spent.
 * Days after today are outlined only.
 */
export function SpendingCalendar({
	month,
	daily,
	referenceDay,
	lightThreshold,
}: {
	month: string;
	daily: number[];
	referenceDay: number;
	/** Days under this amount count as "light days". */
	lightThreshold: number;
}) {
	const [year, monthNumber] = month.split("-").map(Number);
	const offset = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;
	const past = daily.slice(0, referenceDay);
	const sorted = past.filter((v) => v > 0).sort((a, b) => a - b);
	const lightDays = past.filter((v) => v < lightThreshold).length;
	const busiest = past.reduce(
		(best, value, index) =>
			value > best.value ? { value, day: index + 1 } : best,
		{ value: 0, day: 0 },
	);

	const cells: ({ day: number; value: number } | null)[] = [
		...Array.from({ length: offset }, () => null),
		...daily.map((value, index) => ({ day: index + 1, value })),
	];
	while (cells.length % 7) cells.push(null);

	return (
		<div className="flex flex-col gap-3">
			<div
				aria-hidden="true"
				className="grid grid-cols-7 gap-1.5 text-center text-[0.6875rem] text-muted-foreground"
			>
				{weekdayLabels().map((label, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: narrow weekday names repeat
					<span key={index}>{label}</span>
				))}
			</div>
			<ol
				aria-label={m.calendar_label({
					light: lightDays,
					busiest: busiest.day,
				})}
				className="grid grid-cols-7 gap-1.5"
			>
				{cells.map((cell, index) => {
					if (!cell) {
						// biome-ignore lint/suspicious/noArrayIndexKey: empty padding cells
						return <li key={`pad-${index}`} aria-hidden="true" />;
					}
					const future = cell.day > referenceDay;
					const level = future ? 0 : levelOf(cell.value, sorted);
					const isToday =
						cell.day === referenceDay && referenceDay < daily.length;
					return (
						<li
							key={cell.day}
							title={
								future
									? undefined
									: `${cell.day}: ${formatCurrency(cell.value)}`
							}
							className="rise-in grid aspect-square place-items-center rounded-[calc(var(--radius)*0.75)] text-[0.6875rem] font-semibold"
							style={
								{
									"--i": Math.min(index, 12),
									background: future ? "transparent" : LEVELS[level],
									color:
										level >= 3
											? "var(--primary-foreground)"
											: "var(--foreground)",
									border: future
										? "1px dashed var(--border)"
										: isToday
											? "2px solid var(--foreground)"
											: "none",
								} as CSSProperties
							}
						>
							{cell.day}
						</li>
					);
				})}
			</ol>
			<div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
				<span>
					{m.calendar_light_days({
						count: lightDays,
						amount: formatCurrency(lightThreshold),
					})}
				</span>
				<span aria-hidden="true" className="inline-flex items-center gap-1">
					{m.calendar_less()}
					{LEVELS.map((color) => (
						<span
							key={color}
							className="size-3 rounded-[3px]"
							style={{ background: color }}
						/>
					))}
					{m.calendar_more()}
				</span>
			</div>
		</div>
	);
}
