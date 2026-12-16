import type { CSSProperties, ReactNode } from "react";
import { AnimatedNumber } from "#/components/animated-number";
import { netTextClassName } from "#/lib/finance-colors";
import { formatCurrency } from "#/lib/format";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

interface CategoriesStatsCardProps {
	title: ReactNode;
	description: ReactNode;
	income: number;
	expense: number;
	net: number;
}

/**
 * Income, expense and net for a period. Income and expense each get a bar on
 * a shared scale, so the gap between them is visible at a glance.
 */
export function CategoriesStatsCard({
	title,
	description,
	income,
	expense,
	net,
}: CategoriesStatsCardProps) {
	const scale = Math.max(income, expense, 0);
	const share = (amount: number) =>
		scale > 0 ? Math.max(0, Math.min(100, (amount / scale) * 100)) : 0;
	const keptPercent = income > 0 ? Math.round((net / income) * 100) : null;

	return (
		<section aria-label={typeof title === "string" ? title : undefined}>
			<div className="grid overflow-hidden rounded-2xl border bg-card sm:grid-cols-3">
				<Figure
					label={m.category_type_income()}
					value={income}
					valueClassName="text-income"
					bar={share(income)}
					barColor="var(--income)"
					index={0}
				/>
				<Figure
					label={m.category_type_expense()}
					value={expense}
					valueClassName="text-expense"
					bar={share(expense)}
					barColor="var(--expense)"
					index={1}
				/>
				<Figure
					label={m.categories_stats_net()}
					value={net}
					valueClassName={netTextClassName(net)}
					caption={
						keptPercent === null
							? null
							: keptPercent >= 0
								? m.summary_kept({ percent: keptPercent })
								: m.summary_overspent({ percent: -keptPercent })
					}
				/>
			</div>
			<p className="mt-3 px-1 text-xs text-muted-foreground">{description}</p>
		</section>
	);
}

function Figure({
	label,
	value,
	valueClassName,
	bar,
	barColor,
	caption,
	index = 0,
}: {
	label: string;
	value: number;
	valueClassName?: string;
	bar?: number;
	barColor?: string;
	caption?: string | null;
	index?: number;
}) {
	return (
		<div className="flex flex-col gap-3 border-b px-6 py-5 last:border-b-0 sm:border-r sm:border-b-0 sm:last:border-r-0">
			<p className="text-sm text-muted-foreground">{label}</p>
			<AnimatedNumber
				value={value}
				format={formatCurrency}
				className={cn(
					"font-display text-[1.875rem] leading-none font-semibold tracking-[-0.03em] tabular-nums",
					valueClassName,
				)}
			/>
			{bar !== undefined ? (
				<span
					aria-hidden="true"
					className="mt-auto block h-1.5 overflow-hidden rounded-full bg-track"
				>
					<span
						className="bar-grow block h-full rounded-full"
						style={
							{
								width: `${bar}%`,
								background: barColor,
								"--i": index,
							} as CSSProperties
						}
					/>
				</span>
			) : (
				<p className="mt-auto text-xs text-muted-foreground">{caption}</p>
			)}
		</div>
	);
}
