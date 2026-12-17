import type { CSSProperties } from "react";
import { formatCurrencyRounded } from "#/lib/format";
import { m } from "#/paraglide/messages";

const WIDTH = 660;
const HEIGHT = 230;
const TOP = 24;
const BOTTOM = 200;

function cumulative(values: number[]): number[] {
	let sum = 0;
	return values.map((value) => {
		sum += value;
		return sum;
	});
}

/**
 * Cumulative day-to-day spending of this month against the previous one,
 * with a dotted projection from today to the end of the month.
 */
export function PaceChart({
	daily,
	previousDaily,
	referenceDay,
}: {
	daily: number[];
	previousDaily: number[];
	referenceDay: number;
}) {
	const days = daily.length;
	const current = cumulative(daily).slice(0, referenceDay);
	const previous = cumulative(previousDaily);
	const spentSoFar = current.at(-1) ?? 0;
	const projected =
		referenceDay > 0 && referenceDay < days
			? (spentSoFar / referenceDay) * days
			: spentSoFar;
	const max = Math.max(previous.at(-1) ?? 0, projected, spentSoFar, 1) * 1.08;

	const x = (day: number, count: number) =>
		count <= 1 ? 0 : ((day - 1) / (count - 1)) * WIDTH;
	const y = (value: number) => BOTTOM - (value / max) * (BOTTOM - TOP);
	const path = (values: number[], count: number) =>
		values
			.map(
				(value, index) =>
					`${index ? "L" : "M"}${x(index + 1, count).toFixed(1)} ${y(value).toFixed(1)}`,
			)
			.join(" ");

	const line = path(current, days);
	const todayX = x(referenceDay, days);
	const todayY = y(spentSoFar);
	const hasToday = referenceDay > 0;

	return (
		<svg
			viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
			role="img"
			aria-label={m.pace_chart_label({
				spent: formatCurrencyRounded(spentSoFar),
				previous: formatCurrencyRounded(previous.at(-1) ?? 0),
			})}
			className="block h-auto w-full overflow-visible"
		>
			<defs>
				<linearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="var(--primary)" stopOpacity="0.28" />
					<stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
				</linearGradient>
			</defs>
			{[0.25, 0.5, 0.75].map((share) => (
				<line
					key={share}
					x1="0"
					x2={WIDTH}
					y1={TOP + (BOTTOM - TOP) * share}
					y2={TOP + (BOTTOM - TOP) * share}
					stroke="var(--border)"
				/>
			))}
			{previous.length > 0 && (
				<path
					d={path(previous, previous.length)}
					fill="none"
					stroke="var(--muted-foreground)"
					strokeOpacity="0.6"
					strokeWidth="2"
					strokeDasharray="4 5"
				/>
			)}
			{hasToday && (
				<>
					<path
						className="fade-in"
						d={`${line} L${todayX.toFixed(1)} ${BOTTOM} L0 ${BOTTOM} Z`}
						fill="url(#pace-fill)"
					/>
					<path
						className="line-draw"
						d={line}
						pathLength={1}
						fill="none"
						stroke="var(--primary)"
						strokeWidth="3"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
					{referenceDay < days && (
						<path
							className="fade-in"
							d={`M${todayX.toFixed(1)} ${todayY.toFixed(1)} L${WIDTH} ${y(projected).toFixed(1)}`}
							fill="none"
							stroke="var(--primary)"
							strokeOpacity="0.55"
							strokeWidth="2"
							strokeDasharray="1 6"
							strokeLinecap="round"
							style={{ "--i": 6 } as CSSProperties}
						/>
					)}
					<circle
						className="pulse-soft"
						cx={todayX}
						cy={todayY}
						r="12"
						fill="var(--primary)"
						fillOpacity="0.2"
					/>
					<circle
						cx={todayX}
						cy={todayY}
						r="6"
						fill="var(--primary)"
						stroke="var(--card)"
						strokeWidth="3"
					/>
				</>
			)}
			<g fontSize="12" fill="var(--muted-foreground)" className="font-figures">
				<text x="0" y={HEIGHT - 4}>
					1
				</text>
				{hasToday && referenceDay < days && (
					<text
						x={Math.min(Math.max(todayX, 40), WIDTH - 80)}
						y={HEIGHT - 4}
						textAnchor="middle"
					>
						{m.pace_today()}
					</text>
				)}
				<text x={WIDTH} y={HEIGHT - 4} textAnchor="end">
					{days}
				</text>
			</g>
		</svg>
	);
}
