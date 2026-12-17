import type { CSSProperties } from "react";
import { formatCurrencyRounded } from "#/lib/format";
import { m } from "#/paraglide/messages";

const WIDTH = 720;
const LEFT_X = 150;
const RIGHT_X = 470;
const NODE = 12;
const GAP = 8;
const MIN_SLOT = 20;
const MAX_TARGETS = 6;
const COLORS = [
	"var(--chart-2)",
	"var(--chart-3)",
	"var(--chart-4)",
	"var(--chart-5)",
];

interface Flow {
	name: string;
	amount: number;
	color: string;
}

/**
 * Where the month's income went: one ribbon per expense category, and one for
 * what is left over. When spending exceeds income, the gap is drawn as money
 * taken from savings on the left.
 */
export function MoneyFlow({
	income,
	expenses,
}: {
	income: number;
	expenses: { name: string; amount: number }[];
}) {
	const sorted = expenses
		.filter((expense) => expense.amount > 0)
		.sort((a, b) => b.amount - a.amount);
	const shown = sorted.slice(0, MAX_TARGETS);
	const rest = sorted.slice(MAX_TARGETS).reduce((s, e) => s + e.amount, 0);
	const spent = sorted.reduce((s, e) => s + e.amount, 0);

	const targets: Flow[] = [];
	if (income > spent) {
		targets.push({
			name: m.flow_left_over(),
			amount: income - spent,
			color: "var(--primary)",
		});
	}
	shown.forEach((expense, index) => {
		targets.push({ ...expense, color: COLORS[index % COLORS.length] });
	});
	if (rest > 0) {
		targets.push({ name: m.flow_other(), amount: rest, color: COLORS[3] });
	}

	const sources: Flow[] = [];
	if (income > 0) {
		sources.push({
			name: m.flow_income(),
			amount: income,
			color: "var(--foreground)",
		});
	}
	if (spent > income) {
		sources.push({
			name: m.flow_from_savings(),
			amount: spent - income,
			color: "var(--expense)",
		});
	}

	const total = Math.max(income, spent);
	if (total <= 0 || targets.length === 0) return null;

	// Scale so the right column, with its minimum slot heights, fits ~360px.
	const scale = 300 / total;
	const slots = targets.map((t) => Math.max(t.amount * scale, MIN_SLOT));
	const height = slots.reduce((s, h) => s + h + GAP, 0) + 12;
	const leftHeight = total * scale;
	let leftY = (height - leftHeight) / 2;
	const leftTop = leftY;

	let rightY = 6;
	const ribbons = targets.map((target, index) => {
		const h = target.amount * scale;
		const slot = slots[index];
		const y1 = rightY + (slot - h) / 2;
		const a0 = leftY;
		const a1 = leftY + h;
		leftY = a1;
		const labelY = rightY + slot / 2 + 4.5;
		rightY += slot + GAP;
		const mid = (LEFT_X + RIGHT_X) / 2;
		return {
			...target,
			d: `M${LEFT_X} ${a0} C${mid} ${a0} ${mid} ${y1} ${RIGHT_X} ${y1} L${RIGHT_X} ${y1 + h} C${mid} ${y1 + h} ${mid} ${a1} ${LEFT_X} ${a1} Z`,
			y1,
			h,
			labelY,
		};
	});

	let sourceY = leftTop;
	const sourceNodes = sources.map((source) => {
		const h = source.amount * scale;
		const node = { ...source, y: sourceY, h };
		sourceY += h;
		return node;
	});

	const label = [
		...sources.map((s) => `${s.name} ${formatCurrencyRounded(s.amount)}`),
		...targets.map((t) => `${t.name} ${formatCurrencyRounded(t.amount)}`),
	].join(", ");

	return (
		<svg
			viewBox={`0 0 ${WIDTH} ${height}`}
			role="img"
			aria-label={label}
			className="block h-auto w-full"
		>
			{ribbons.map((ribbon, index) => (
				<g
					key={ribbon.name}
					className="fade-in"
					style={{ "--i": index } as CSSProperties}
				>
					<path d={ribbon.d} fill={ribbon.color} fillOpacity="0.3" />
					<rect
						x={RIGHT_X}
						y={ribbon.y1}
						width={NODE}
						height={Math.max(ribbon.h, 2)}
						rx="3"
						fill={ribbon.color}
					/>
					<text
						x={RIGHT_X + NODE + 12}
						y={ribbon.labelY}
						fontSize="13"
						fill="var(--muted-foreground)"
					>
						{ribbon.name}{" "}
						<tspan
							className="font-figures"
							fill="var(--foreground)"
							fontWeight="600"
						>
							{formatCurrencyRounded(ribbon.amount)}
						</tspan>
					</text>
				</g>
			))}
			{sourceNodes.map((source) => (
				<g key={source.name}>
					<rect
						x={LEFT_X - 14}
						y={source.y}
						width="14"
						height={Math.max(source.h, 2)}
						rx="4"
						fill={source.color}
					/>
					<text
						x={LEFT_X - 26}
						y={source.y + source.h / 2 - 6}
						textAnchor="end"
						fontSize="13"
						fill="var(--muted-foreground)"
					>
						{source.name}
					</text>
					<text
						x={LEFT_X - 26}
						y={source.y + source.h / 2 + 14}
						textAnchor="end"
						fontSize="17"
						fontWeight="600"
						fill="var(--foreground)"
						className="font-figures"
					>
						{formatCurrencyRounded(source.amount)}
					</text>
				</g>
			))}
		</svg>
	);
}
