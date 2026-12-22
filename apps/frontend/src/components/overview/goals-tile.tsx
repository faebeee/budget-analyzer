import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import {
	formatGoalMonth,
	GoalProgressBar,
	GoalStatusPill,
} from "#/components/goal-parts";
import { Tile, TileHeader } from "#/components/tile";
import { useGoals } from "#/hooks/use-goals";
import { formatCurrencyRounded } from "#/lib/format";
import { summarizeGoal } from "#/lib/goals";
import { m } from "#/paraglide/messages";

/** How many open goals the overview shows. */
const SHOWN = 4;

/** The open goals, soonest deadline first, on the overview. */
export function GoalsTile({ index }: { index: number }) {
	const { data: goals } = useGoals();
	if (!goals) return null;

	const today = new Date();
	const open = goals
		.map((goal) => ({ goal, summary: summarizeGoal(goal, today) }))
		.filter(({ summary }) => summary.status !== "reached");
	const shown = open.slice(0, SHOWN);

	return (
		<Tile index={index} labelledBy="goals-heading">
			<TileHeader
				id="goals-heading"
				title={m.overview_goals_title()}
				aside={
					goals.length > 0 && (
						<Link
							to="/goals"
							search={{}}
							className="font-medium text-primary hover:underline"
						>
							{m.overview_goals_all({ count: goals.length })}
						</Link>
					)
				}
				className="mb-4"
			/>
			{shown.length === 0 ? (
				<div className="flex flex-wrap items-center justify-between gap-4">
					<p className="text-sm text-muted-foreground">
						{goals.length === 0
							? m.overview_goals_empty()
							: m.overview_goals_all_reached()}
					</p>
					<Link
						to="/goals"
						search={{ new: true }}
						className="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium hover:bg-muted"
					>
						<Plus className="size-4" />
						{m.goals_add()}
					</Link>
				</div>
			) : (
				<ul className="grid gap-x-8 gap-y-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))]">
					{shown.map(({ goal, summary }, position) => {
						const behind =
							summary.status === "behind" || summary.status === "overdue";
						const monthly =
							behind && summary.catchUp !== null
								? summary.catchUp
								: summary.perMonth;
						return (
							<li key={goal.id}>
								<Link
									to="/goal/$goalId"
									params={{ goalId: String(goal.id) }}
									className="group flex flex-col gap-2"
								>
									<span className="flex items-center justify-between gap-3">
										<span className="truncate font-medium group-hover:underline">
											{goal.name}
										</span>
										<GoalStatusPill status={summary.status} />
									</span>
									<GoalProgressBar
										progress={summary.progress}
										planShare={
											summary.tracked
												? summary.planNow / goal.target
												: undefined
										}
										status={summary.status}
										index={position}
									/>
									<span className="flex justify-between gap-3 text-xs text-muted-foreground">
										<span className="font-figures">
											{formatCurrencyRounded(summary.saved)} /{" "}
											{formatCurrencyRounded(goal.target)}
										</span>
										<span>
											{m.overview_goals_line({
												amount: formatCurrencyRounded(monthly),
												date: formatGoalMonth(goal.targetDate),
											})}
										</span>
									</span>
								</Link>
							</li>
						);
					})}
				</ul>
			)}
		</Tile>
	);
}
