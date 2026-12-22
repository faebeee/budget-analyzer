import type { CSSProperties } from "react";
import { type GoalStatus, monthsBetween, parseDate } from "#/lib/goals";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export function goalStatusLabel(status: GoalStatus): string {
	switch (status) {
		case "reached":
			return m.goal_status_reached();
		case "overdue":
			return m.goal_status_overdue();
		case "ahead":
			return m.goal_status_ahead();
		case "onTrack":
			return m.goal_status_on_track();
		case "behind":
			return m.goal_status_behind();
		case "untracked":
			return m.goal_status_untracked();
	}
}

const statusClass: Record<GoalStatus, string> = {
	reached: "bg-primary text-primary-foreground",
	ahead: "bg-income/10 text-income",
	onTrack: "bg-income/10 text-income",
	behind: "bg-expense/10 text-expense",
	overdue: "bg-expense text-background",
	untracked: "bg-muted text-muted-foreground",
};

export function GoalStatusPill({
	status,
	className,
}: {
	status: GoalStatus;
	className?: string;
}) {
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
				statusClass[status],
				className,
			)}
		>
			<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
			{goalStatusLabel(status)}
		</span>
	);
}

/** Saved so far, with a tick where the plan says the goal should be. */
export function GoalProgressBar({
	progress,
	planShare,
	status,
	index = 0,
	className,
}: {
	progress: number;
	/** Where the plan stands today, as a share of the target. */
	planShare?: number;
	status: GoalStatus;
	/** Staggers the bar's entrance among others. */
	index?: number;
	className?: string;
}) {
	const behind = status === "behind" || status === "overdue";
	return (
		<div
			role="progressbar"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(progress * 100)}
			className={cn("relative h-2.5 rounded-full bg-track", className)}
		>
			<div
				className={cn(
					"bar-grow absolute inset-y-0 left-0 rounded-full",
					behind ? "bg-expense" : "bg-primary",
				)}
				style={{ width: `${progress * 100}%`, "--i": index } as CSSProperties}
			/>
			{planShare !== undefined && planShare > 0 && planShare < 1 && (
				<span
					aria-hidden="true"
					className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-foreground/60"
					style={{ left: `${planShare * 100}%` }}
				/>
			)}
		</div>
	);
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
	day: "numeric",
	month: "short",
	year: "numeric",
});
const monthFormat = new Intl.DateTimeFormat(undefined, {
	month: "short",
	year: "numeric",
});
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** `YYYY-MM-DD` (or a date) as "1 Dec 2028". */
export function formatGoalDate(value: string | Date): string {
	return dateFormat.format(
		typeof value === "string" ? parseDate(value) : value,
	);
}

/** A date as "Dec 2028". */
export function formatGoalMonth(value: string | Date): string {
	return monthFormat.format(
		typeof value === "string" ? parseDate(value) : value,
	);
}

/** How far away a date is: "in 16 months", "in 4.5 years", "3 months ago". */
export function formatDistance(
	value: string | Date,
	today = new Date(),
): string {
	const date = typeof value === "string" ? parseDate(value) : value;
	const months = monthsBetween(today, date);
	if (Math.abs(months) < 1) {
		const days = Math.round((date.getTime() - today.getTime()) / 86_400_000);
		return relative.format(days, "day");
	}
	if (Math.abs(months) < 24) {
		return relative.format(Math.round(months), "month");
	}
	return relative.format(Math.round((months / 12) * 2) / 2, "year");
}

/** A duration in months: "6 months", "1 year", "2.5 years". */
export function formatDuration(months: number): string {
	const rounded = Math.round(months);
	if (rounded < 12 || rounded % 12 !== 0) {
		if (rounded < 24) return m.goal_duration_months({ count: rounded });
		return m.goal_duration_years({ count: Math.round((months / 12) * 2) / 2 });
	}
	return rounded === 12
		? m.goal_duration_year()
		: m.goal_duration_years({ count: rounded / 12 });
}
