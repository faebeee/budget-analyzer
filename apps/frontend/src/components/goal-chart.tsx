import {
	Area,
	CartesianGrid,
	ComposedChart,
	Line,
	ReferenceLine,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { type ChartConfig, ChartContainer } from "#/components/ui/chart";
import { formatCurrencyRounded } from "#/lib/format";
import type { GoalChart as GoalChartData } from "#/lib/goals";
import { m } from "#/paraglide/messages";

const chartConfig = {
	plan: { label: m.goal_series_plan(), color: "var(--muted-foreground)" },
	actual: { label: m.goal_series_actual(), color: "var(--primary)" },
	projection: { label: m.goal_series_projection(), color: "var(--net)" },
} satisfies ChartConfig;

const monthTick = new Intl.DateTimeFormat(undefined, { month: "short" });
const monthYearTick = new Intl.DateTimeFormat(undefined, {
	month: "short",
	year: "2-digit",
});
const yearTick = new Intl.DateTimeFormat(undefined, { year: "numeric" });
const tooltipDate = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "long",
	year: "numeric",
});

/** Compact axis amounts: 1.2k, 15k. */
const compact = new Intl.NumberFormat(undefined, {
	notation: "compact",
	maximumFractionDigits: 1,
});

interface TooltipEntry {
	dataKey?: string | number;
	value?: number | string;
}

function GoalTooltip({
	active,
	label,
	payload,
}: {
	active?: boolean;
	label?: number | string;
	payload?: TooltipEntry[];
}) {
	if (!active || !payload?.length || label === undefined) return null;
	const value = (key: keyof typeof chartConfig) => {
		const entry = payload.find((item) => item.dataKey === key);
		return typeof entry?.value === "number" ? entry.value : undefined;
	};
	const plan = value("plan");
	const actual = value("actual");
	const projection = value("projection");
	const rows: [keyof typeof chartConfig, number][] = [];
	if (actual !== undefined) rows.push(["actual", actual]);
	// At today the projection starts where the saved amount ends.
	if (projection !== undefined && actual === undefined) {
		rows.push(["projection", projection]);
	}
	if (plan !== undefined) rows.push(["plan", plan]);

	return (
		<div className="grid min-w-44 gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs shadow-xl">
			<p className="font-medium">
				{tooltipDate.format(new Date(Number(label)))}
			</p>
			{rows.map(([key, amount]) => (
				<div key={key} className="flex items-center gap-2">
					<span
						aria-hidden="true"
						className="size-2.5 rounded-[2px]"
						style={{ background: `var(--color-${key})` }}
					/>
					<span className="text-muted-foreground">
						{chartConfig[key].label}
					</span>
					<span className="font-figures ml-auto font-medium">
						{formatCurrencyRounded(amount)}
					</span>
				</div>
			))}
			{plan !== undefined && actual !== undefined && (
				<p
					className={
						actual >= plan
							? "text-income font-medium"
							: "text-expense font-medium"
					}
				>
					{actual >= plan
						? m.goal_ahead_by({ amount: formatCurrencyRounded(actual - plan) })
						: m.goal_behind_by({
								amount: formatCurrencyRounded(plan - actual),
							})}
				</p>
			)}
		</div>
	);
}

/** The plan, what was saved and where the current pace leads. */
export function GoalChart({
	chart,
	target,
	compactAxis = false,
}: {
	chart: GoalChartData;
	target: number;
	compactAxis?: boolean;
}) {
	const multiYear =
		new Date(chart.end).getFullYear() !== new Date(chart.start).getFullYear();
	const formatTick = (time: number) => {
		const date = new Date(time);
		if (chart.yearTicks) return yearTick.format(date);
		return multiYear && date.getMonth() === 0
			? monthYearTick.format(date)
			: monthTick.format(date);
	};
	const hasActual = chart.points.some((point) => point.actual !== undefined);
	const hasProjection = chart.points.some(
		(point) => point.projection !== undefined,
	);

	return (
		<div>
			<ChartContainer
				config={chartConfig}
				className={compactAxis ? "aspect-[3/1] w-full" : "aspect-[5/2] w-full"}
			>
				<ComposedChart
					data={chart.points}
					margin={{ top: 16, right: 12, bottom: 0, left: 4 }}
				>
					<defs>
						<linearGradient id="goalSaved" x1="0" y1="0" x2="0" y2="1">
							<stop
								offset="5%"
								stopColor="var(--color-actual)"
								stopOpacity={0.3}
							/>
							<stop
								offset="95%"
								stopColor="var(--color-actual)"
								stopOpacity={0}
							/>
						</linearGradient>
					</defs>
					<CartesianGrid vertical={false} />
					<XAxis
						dataKey="time"
						type="number"
						scale="time"
						domain={[chart.start, chart.end]}
						ticks={chart.ticks}
						tickFormatter={formatTick}
						tickLine={false}
						axisLine={false}
						tickMargin={8}
					/>
					<YAxis
						tickLine={false}
						axisLine={false}
						width={48}
						domain={[0, (max: number) => Math.max(max, target) * 1.05]}
						tickFormatter={(value: number) => compact.format(value)}
					/>
					<Tooltip
						content={<GoalTooltip />}
						cursor={{ stroke: "var(--border)" }}
					/>
					<ReferenceLine
						y={target}
						stroke="var(--foreground)"
						strokeOpacity={0.5}
						strokeDasharray="2 4"
						label={{
							value: `${m.goal_series_target()} ${formatCurrencyRounded(target)}`,
							position: "insideTopLeft",
							fill: "var(--muted-foreground)",
							fontSize: 11,
							dy: -14,
						}}
					/>
					{chart.today > chart.start && chart.today < chart.end && (
						<ReferenceLine
							x={chart.today}
							stroke="var(--border)"
							label={{
								value: m.goal_today(),
								position: "insideTopRight",
								fill: "var(--muted-foreground)",
								fontSize: 11,
							}}
						/>
					)}
					<Line
						dataKey="plan"
						type="linear"
						stroke="var(--color-plan)"
						strokeWidth={1.5}
						dot={false}
						activeDot={false}
						connectNulls
						isAnimationActive={false}
					/>
					{hasActual && (
						<Area
							dataKey="actual"
							type="linear"
							stroke="var(--color-actual)"
							strokeWidth={2.5}
							fill="url(#goalSaved)"
							fillOpacity={1}
							connectNulls
						/>
					)}
					{hasProjection && (
						<Line
							dataKey="projection"
							type="linear"
							stroke="var(--color-projection)"
							strokeWidth={2}
							strokeDasharray="6 5"
							dot={false}
							connectNulls
						/>
					)}
				</ComposedChart>
			</ChartContainer>
			<ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
				{hasActual && (
					<LegendItem color="var(--primary)" label={m.goal_series_actual()} />
				)}
				<LegendItem
					color="var(--muted-foreground)"
					label={m.goal_series_plan()}
				/>
				{hasProjection && (
					<LegendItem
						color="var(--net)"
						label={m.goal_series_projection()}
						dashed
					/>
				)}
			</ul>
		</div>
	);
}

function LegendItem({
	color,
	label,
	dashed = false,
}: {
	color: string;
	label: string;
	dashed?: boolean;
}) {
	return (
		<li className="flex items-center gap-2">
			<span
				aria-hidden="true"
				className="w-5 border-t-2"
				style={{ borderColor: color, borderStyle: dashed ? "dashed" : "solid" }}
			/>
			{label}
		</li>
	);
}
