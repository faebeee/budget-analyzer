import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus, Target } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import type { Goal } from "#/api/goals";
import { AnimatedNumber } from "#/components/animated-number";
import {
	GoalFormDialog,
	type GoalFormValues,
} from "#/components/goal-form-dialog";
import {
	formatDistance,
	formatGoalMonth,
	GoalProgressBar,
	GoalStatusPill,
} from "#/components/goal-parts";
import { Notice, Page, PageHeader } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { Tile } from "#/components/tile";
import { Button } from "#/components/ui/button";
import { useCategories } from "#/hooks/use-categories";
import { useCreateGoal, useGoals } from "#/hooks/use-goals";
import { ApiError } from "#/lib/api-client";
import { formatCurrencyRounded } from "#/lib/format";
import { type GoalSummary, summarizeGoal } from "#/lib/goals";
import { m } from "#/paraglide/messages";

const searchSchema = z.object({
	/** Open the "new goal" form (from the command menu). */
	new: z.boolean().optional(),
});

export const Route = createFileRoute("/goals")({
	component: GoalsPage,
	validateSearch: searchSchema,
});

function GoalsPage() {
	const { new: openNew } = Route.useSearch();
	const navigate = useNavigate();
	const goals = useGoals();
	const categories = useCategories();
	const createGoal = useCreateGoal();
	const [formOpen, setFormOpen] = useState(false);

	useEffect(() => {
		if (!openNew) return;
		setFormOpen(true);
		navigate({ to: "/goals", search: {}, replace: true });
	}, [openNew, navigate]);

	const handleSubmit = async (values: GoalFormValues) => {
		try {
			const goal = await createGoal.mutateAsync(values);
			toast.success(m.goal_created());
			setFormOpen(false);
			navigate({
				to: "/goal/$goalId",
				params: { goalId: String(goal.id) },
			});
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const today = new Date();
	const summaries = (goals.data ?? []).map(
		(goal) => [goal, summarizeGoal(goal, today)] as const,
	);
	const open = summaries.filter(([, summary]) => summary.status !== "reached");
	const monthlyTotal = open.reduce(
		(total, [, summary]) => total + (summary.catchUp ?? summary.perMonth),
		0,
	);

	return (
		<Page>
			<PageHeader
				title={m.goals_title()}
				description={m.goals_subtitle()}
				actions={
					<Button onClick={() => setFormOpen(true)} className="rounded-full">
						<Plus />
						{m.goals_add()}
					</Button>
				}
			/>

			{goals.isLoading || categories.isLoading ? (
				<PageSkeleton />
			) : goals.isError ? (
				<Notice tone="error">{m.goals_error()}</Notice>
			) : summaries.length === 0 ? (
				<EmptyGoals onCreate={() => setFormOpen(true)} />
			) : (
				<div className="flex flex-col gap-4">
					{open.length > 1 && (
						<p className="rise-in text-[0.9375rem] text-muted-foreground">
							{m.goals_monthly_total({ count: open.length })}{" "}
							<strong className="font-figures font-semibold text-foreground">
								{m.goal_per_month({
									amount: formatCurrencyRounded(monthlyTotal),
								})}
							</strong>
						</p>
					)}
					<ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
						{summaries.map(([goal, summary], index) => (
							<li key={goal.id}>
								<GoalCard goal={goal} summary={summary} index={index} />
							</li>
						))}
					</ul>
				</div>
			)}

			<GoalFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				categories={categories.data ?? []}
				onSubmit={handleSubmit}
				isSubmitting={createGoal.isPending}
			/>
		</Page>
	);
}

function GoalCard({
	goal,
	summary,
	index,
}: {
	goal: Goal;
	summary: GoalSummary;
	index: number;
}) {
	const reached = summary.status === "reached";
	const behind = summary.status === "behind" || summary.status === "overdue";
	return (
		<Link
			to="/goal/$goalId"
			params={{ goalId: String(goal.id) }}
			className="rise-in flex h-full flex-col gap-4 rounded-[calc(var(--radius)*2.2)] border bg-card p-6 transition-colors hover:border-foreground/25"
			style={{ "--i": index } as CSSProperties}
		>
			<div className="flex items-start justify-between gap-3">
				<div className="min-w-0">
					<h2 className="font-display truncate text-lg font-semibold tracking-[-0.02em]">
						{goal.name}
					</h2>
					<p className="truncate text-sm text-muted-foreground">
						{goal.category?.name ?? m.goal_no_category()}
					</p>
				</div>
				<GoalStatusPill status={summary.status} />
			</div>

			<div>
				<p className="flex flex-wrap items-baseline gap-x-2">
					<AnimatedNumber
						value={summary.tracked ? summary.saved : goal.startingAmount}
						format={formatCurrencyRounded}
						className="font-figures text-3xl font-semibold tracking-[-0.04em]"
					/>
					<span className="text-sm text-muted-foreground">
						{m.goal_of_target({ target: formatCurrencyRounded(goal.target) })}
					</span>
				</p>
				<GoalProgressBar
					className="mt-3"
					progress={summary.progress}
					planShare={
						summary.tracked && !reached
							? summary.planNow / goal.target
							: undefined
					}
					status={summary.status}
					index={index}
				/>
			</div>

			<dl className="mt-auto grid grid-cols-2 gap-3 text-sm">
				<div>
					<dt className="text-muted-foreground">
						{behind && summary.catchUp !== null
							? m.goal_card_catch_up()
							: m.goal_card_per_month()}
					</dt>
					<dd className="font-figures font-semibold">
						{reached
							? "–"
							: formatCurrencyRounded(
									behind && summary.catchUp !== null
										? summary.catchUp
										: summary.perMonth,
								)}
					</dd>
				</div>
				<div className="text-right">
					<dt className="text-muted-foreground">
						{m.goal_card_by({ date: formatGoalMonth(goal.targetDate) })}
					</dt>
					<dd className="font-semibold">{formatDistance(goal.targetDate)}</dd>
				</div>
			</dl>
		</Link>
	);
}

function EmptyGoals({ onCreate }: { onCreate: () => void }) {
	return (
		<Tile className="flex flex-col items-center gap-3 px-8 py-14 text-center">
			<span className="grid size-14 place-items-center rounded-full bg-primary/10 text-primary">
				<Target className="size-7" />
			</span>
			<h2 className="font-display text-xl font-semibold tracking-[-0.02em]">
				{m.goals_empty_title()}
			</h2>
			<p className="max-w-[52ch] text-sm leading-relaxed text-muted-foreground">
				{m.goals_empty_body()}
			</p>
			<Button onClick={onCreate} className="mt-2 rounded-full">
				<Plus />
				{m.goals_add()}
			</Button>
		</Tile>
	);
}
