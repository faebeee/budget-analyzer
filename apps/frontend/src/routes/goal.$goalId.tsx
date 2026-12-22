import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
	Bar,
	BarChart,
	CartesianGrid,
	ReferenceLine,
	XAxis,
	YAxis,
} from "recharts";
import { toast } from "sonner";
import type { Goal, UpdateGoalInput } from "#/api/goals";
import { AnimatedNumber } from "#/components/animated-number";
import { GoalChart } from "#/components/goal-chart";
import {
	GoalFormDialog,
	type GoalFormValues,
} from "#/components/goal-form-dialog";
import {
	formatDuration,
	formatGoalDate,
	formatGoalMonth,
	GoalProgressBar,
	GoalStatusPill,
} from "#/components/goal-parts";
import { Notice, Page } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { Tile, TileHeader } from "#/components/tile";
import { Button } from "#/components/ui/button";
import {
	type ChartConfig,
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "#/components/ui/chart";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { useCategories } from "#/hooks/use-categories";
import { useDeleteGoal, useGoals, useUpdateGoal } from "#/hooks/use-goals";
import { ApiError } from "#/lib/api-client";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import {
	addMonths,
	buildGoalChart,
	type GoalSummary,
	goalMonths,
	PACE_MONTHS,
	parseDate,
	summarizeGoal,
	toIsoDate,
} from "#/lib/goals";
import { formatShortMonth } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/goal/$goalId")({
	component: GoalPage,
});

function GoalPage() {
	const { goalId } = Route.useParams();
	const id = Number(goalId);
	const navigate = useNavigate();
	const goals = useGoals();
	const categories = useCategories();
	const updateGoal = useUpdateGoal();
	const deleteGoal = useDeleteGoal();
	const [formOpen, setFormOpen] = useState(false);
	const [deleteOpen, setDeleteOpen] = useState(false);

	const goal = goals.data?.find((g) => g.id === id);
	const sharing = (goals.data ?? []).filter(
		(other) =>
			goal?.category &&
			other.id !== goal.id &&
			other.achievedAt === null &&
			other.category?.id === goal.category.id,
	);

	const update = async (input: UpdateGoalInput, message: string) => {
		try {
			await updateGoal.mutateAsync({ id, input });
			toast.success(message);
			return true;
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
			return false;
		}
	};

	const handleSubmit = async (values: GoalFormValues) => {
		if (await update(values, m.goal_updated())) setFormOpen(false);
	};

	const handleDelete = async () => {
		try {
			await deleteGoal.mutateAsync(id);
			toast.success(m.goal_deleted());
			setDeleteOpen(false);
			navigate({ to: "/goals" });
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	return (
		<Page>
			<nav aria-label={m.nav_goals()} className="rise-in pb-3">
				<p className="text-sm text-muted-foreground">
					<Link to="/goals" className="hover:text-foreground hover:underline">
						{m.nav_goals()}
					</Link>{" "}
					/ {goal?.name ?? "…"}
				</p>
			</nav>

			{goals.isLoading || categories.isLoading ? (
				<PageSkeleton />
			) : goals.isError ? (
				<Notice tone="error">{m.goals_error()}</Notice>
			) : !goal ? (
				<Notice>{m.goal_not_found()}</Notice>
			) : (
				<GoalDetail
					goal={goal}
					sharing={sharing}
					busy={updateGoal.isPending}
					onEdit={() => setFormOpen(true)}
					onDelete={() => setDeleteOpen(true)}
					onUpdate={update}
				/>
			)}

			<GoalFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				goal={goal}
				categories={categories.data ?? []}
				onSubmit={handleSubmit}
				isSubmitting={updateGoal.isPending}
			/>

			<Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{m.goal_delete()}</DialogTitle>
						<DialogDescription>
							{m.goal_delete_confirm({ name: goal?.name ?? "" })}
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setDeleteOpen(false)}
							disabled={deleteGoal.isPending}
						>
							{m.category_cancel()}
						</Button>
						<Button
							variant="destructive"
							onClick={handleDelete}
							disabled={deleteGoal.isPending}
						>
							{m.category_delete()}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Page>
	);
}

function GoalDetail({
	goal,
	sharing,
	busy,
	onEdit,
	onDelete,
	onUpdate,
}: {
	goal: Goal;
	sharing: Goal[];
	busy: boolean;
	onEdit: () => void;
	onDelete: () => void;
	onUpdate: (input: UpdateGoalInput, message: string) => Promise<boolean>;
}) {
	const today = new Date();
	const summary = summarizeGoal(goal, today);
	const chart = buildGoalChart(goal, summary, today);
	const reached = summary.status === "reached";
	const markedReached = goal.achievedAt !== null;

	return (
		<div className="flex flex-col gap-4">
			<header className="rise-in flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-2">
				<div className="min-w-0">
					<div className="flex flex-wrap items-center gap-3">
						<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
							{goal.name}
						</h1>
						<GoalStatusPill status={summary.status} className="text-sm" />
					</div>
					<p className="mt-2 text-[0.9375rem] text-muted-foreground">
						{m.goal_header({
							target: formatCurrencyRounded(goal.target),
							date: formatGoalDate(goal.targetDate),
						})}
						{" · "}
						{goal.category ? (
							<Link
								to="/category/$categoryId"
								params={{ categoryId: String(goal.category.id) }}
								className="hover:text-foreground hover:underline"
							>
								{goal.category.name}
							</Link>
						) : (
							m.goal_no_category()
						)}
					</p>
				</div>
				<div className="flex flex-wrap gap-2">
					<Button variant="outline" className="rounded-full" onClick={onEdit}>
						<Pencil />
						{m.goal_edit()}
					</Button>
					{markedReached ? (
						<Button
							variant="outline"
							className="rounded-full"
							disabled={busy}
							onClick={() => onUpdate({ achieved: false }, m.goal_reopened())}
						>
							<RotateCcw />
							{m.goal_reopen()}
						</Button>
					) : (
						!reached && (
							<Button
								variant="outline"
								className="rounded-full"
								disabled={busy}
								onClick={() =>
									onUpdate({ achieved: true }, m.goal_marked_reached())
								}
							>
								<Check />
								{m.goal_mark_reached()}
							</Button>
						)
					)}
					<Button
						variant="ghost"
						size="icon"
						aria-label={m.goal_delete()}
						onClick={onDelete}
					>
						<Trash2 />
					</Button>
				</div>
			</header>

			<Hints
				goal={goal}
				summary={summary}
				sharing={sharing}
				busy={busy}
				onEdit={onEdit}
				onUpdate={onUpdate}
			/>

			<StatTiles goal={goal} summary={summary} />

			<Tile index={5} labelledBy="goal-chart-heading">
				<TileHeader
					id="goal-chart-heading"
					title={m.goal_chart_title()}
					aside={m.goal_chart_range({
						from: formatGoalMonth(goal.startDate),
						to: formatGoalMonth(goal.targetDate),
					})}
					className="mb-4"
				/>
				<GoalChart chart={chart} target={goal.target} />
			</Tile>

			{summary.tracked && <MonthByMonth goal={goal} summary={summary} />}
		</div>
	);
}

function Hints({
	goal,
	summary,
	sharing,
	busy,
	onEdit,
	onUpdate,
}: {
	goal: Goal;
	summary: GoalSummary;
	sharing: Goal[];
	busy: boolean;
	onEdit: () => void;
	onUpdate: (input: UpdateGoalInput, message: string) => Promise<boolean>;
}) {
	const hints: ReactNode[] = [];
	if (summary.status === "reached") {
		hints.push(
			<Hint key="reached" tone="good" title={m.goal_reached_title()}>
				{m.goal_reached_body({ target: formatCurrencyRounded(goal.target) })}
			</Hint>,
		);
	} else if (summary.status === "overdue") {
		const extended = toIsoDate(addMonths(parseDate(goal.targetDate), 12));
		hints.push(
			<Hint
				key="overdue"
				tone="bad"
				title={m.goal_overdue_title()}
				action={
					<Button
						size="sm"
						variant="outline"
						className="rounded-full"
						disabled={busy}
						onClick={() => onUpdate({ targetDate: extended }, m.goal_updated())}
					>
						{m.goal_extend({ date: formatGoalMonth(extended) })}
					</Button>
				}
			>
				{summary.tracked
					? m.goal_overdue_body({
							amount: formatCurrencyRounded(summary.remaining),
						})
					: m.goal_overdue_body_untracked()}
			</Hint>,
		);
	}
	if (!goal.category) {
		hints.push(
			<Hint
				key="untracked"
				title={m.goal_untracked_title()}
				action={
					<Button
						size="sm"
						variant="outline"
						className="rounded-full"
						onClick={onEdit}
					>
						{m.goal_connect_category()}
					</Button>
				}
			>
				{m.goal_untracked_body()}
			</Hint>,
		);
	}
	if (
		goal.category &&
		goal.earlierTransactionDate &&
		summary.status !== "reached"
	) {
		const from = goal.earlierTransactionDate;
		hints.push(
			<Hint
				key="earlier"
				title={m.goal_earlier_title()}
				action={
					<Button
						size="sm"
						variant="outline"
						className="rounded-full"
						disabled={busy}
						onClick={() => onUpdate({ startDate: from }, m.goal_updated())}
					>
						{m.goal_earlier_action({ date: formatGoalDate(from) })}
					</Button>
				}
			>
				{m.goal_earlier_body({
					category: goal.category.name,
					date: formatGoalDate(from),
				})}
			</Hint>,
		);
	}
	if (sharing.length > 0) {
		hints.push(
			<Hint key="sharing" title={m.goal_shared_title()}>
				{m.goal_shared_body({
					names: sharing.map((other) => other.name).join(", "),
				})}
			</Hint>,
		);
	}
	if (hints.length === 0) return null;
	return <div className="rise-in flex flex-col gap-2">{hints}</div>;
}

function Hint({
	title,
	tone = "muted",
	action,
	children,
}: {
	title: string;
	tone?: "muted" | "good" | "bad";
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border px-5 py-4",
				tone === "good" && "border-primary/30 bg-primary/10",
				tone === "bad" && "border-expense/30 bg-expense/10",
				tone === "muted" && "border-dashed",
			)}
		>
			<div className="min-w-0">
				<p className="font-semibold">{title}</p>
				<p className="text-sm text-muted-foreground">{children}</p>
			</div>
			{action}
		</div>
	);
}

function StatTiles({ goal, summary }: { goal: Goal; summary: GoalSummary }) {
	const reached = summary.status === "reached";
	const projectionLate =
		summary.projectedReach !== null &&
		summary.projectedReach > parseDate(goal.targetDate);

	return (
		<div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
			<Stat index={1} label={m.goal_stat_saved()}>
				<AnimatedNumber
					value={summary.saved}
					format={formatCurrencyRounded}
					className="font-figures block text-3xl font-semibold tracking-[-0.04em]"
				/>
				<GoalProgressBar
					className="mt-3"
					progress={summary.progress}
					planShare={
						summary.tracked && !reached
							? summary.planNow / goal.target
							: undefined
					}
					status={summary.status}
				/>
				<p className="mt-2 text-sm text-muted-foreground">
					{m.goal_stat_saved_hint({
						percent: Math.round(summary.progress * 100),
						remaining: formatCurrencyRounded(summary.remaining),
					})}
				</p>
			</Stat>

			<Stat index={2} label={m.goal_stat_plan()}>
				<span className="font-figures block text-3xl font-semibold tracking-[-0.04em]">
					{formatCurrency(summary.perMonth)}
				</span>
				<p className="mt-2 text-sm text-muted-foreground">
					{m.goal_stat_plan_hint({
						duration: formatDuration(summary.months),
						date: formatGoalMonth(goal.targetDate),
					})}
				</p>
			</Stat>

			<Stat index={3} label={m.goal_stat_difference()}>
				{summary.difference === null ? (
					<span className="block text-3xl font-semibold text-muted-foreground">
						–
					</span>
				) : (
					<span
						className={cn(
							"font-figures block text-3xl font-semibold tracking-[-0.04em]",
							summary.difference >= 0 ? "text-income" : "text-expense",
						)}
					>
						{summary.difference >= 0 ? "+" : "−"}
						{formatCurrencyRounded(Math.abs(summary.difference))}
					</span>
				)}
				<p className="mt-2 text-sm text-muted-foreground">
					{summary.difference === null
						? m.goal_stat_needs_category()
						: m.goal_stat_difference_hint({
								amount: formatCurrencyRounded(summary.planNow),
							})}
				</p>
			</Stat>

			<Stat index={4} label={m.goal_stat_pace()}>
				{!summary.tracked || summary.pace === null ? (
					<>
						<span className="block text-3xl font-semibold text-muted-foreground">
							–
						</span>
						<p className="mt-2 text-sm text-muted-foreground">
							{summary.tracked
								? m.goal_stat_pace_none()
								: m.goal_stat_needs_category()}
						</p>
					</>
				) : reached ? (
					<>
						<span className="block text-3xl font-semibold">✓</span>
						<p className="mt-2 text-sm text-muted-foreground">
							{m.goal_status_reached()}
						</p>
					</>
				) : summary.projectedReach === null ? (
					<>
						<span className="block text-xl font-semibold text-expense">
							{m.goal_projection_never()}
						</span>
						<p className="mt-2 text-sm text-muted-foreground">
							{m.goal_stat_pace_hint({
								amount: formatCurrencyRounded(summary.pace),
								count: PACE_MONTHS,
							})}
						</p>
					</>
				) : (
					<>
						<span
							className={cn(
								"block text-3xl font-semibold tracking-[-0.04em]",
								projectionLate ? "text-expense" : "text-income",
							)}
						>
							{formatGoalMonth(summary.projectedReach)}
						</span>
						<p className="mt-2 text-sm text-muted-foreground">
							{projectionLate
								? m.goal_projection_late()
								: m.goal_projection_on_time()}{" "}
							{m.goal_stat_pace_hint({
								amount: formatCurrencyRounded(summary.pace),
								count: PACE_MONTHS,
							})}
						</p>
						{summary.catchUp !== null &&
							summary.status !== "ahead" &&
							summary.status !== "onTrack" && (
								<p className="mt-3 rounded-xl bg-muted px-3 py-2 text-sm">
									{m.goal_catch_up({
										amount: formatCurrencyRounded(summary.catchUp),
									})}
								</p>
							)}
					</>
				)}
			</Stat>
		</div>
	);
}

function Stat({
	index,
	label,
	children,
}: {
	index: number;
	label: string;
	children: ReactNode;
}) {
	return (
		<Tile index={index} className="flex flex-col p-5">
			<h2 className="mb-1.5 text-sm font-medium text-muted-foreground">
				{label}
			</h2>
			{children}
		</Tile>
	);
}

const monthsConfig = {
	amount: { label: m.goal_series_actual(), color: "var(--primary)" },
} satisfies ChartConfig;

function MonthByMonth({ goal, summary }: { goal: Goal; summary: GoalSummary }) {
	const months = goalMonths(goal).map((entry) => ({
		...entry,
		label: formatShortMonth(entry.month),
	}));
	// Long goals: the last two years are enough to see the rhythm.
	const shown = months.slice(-24);
	if (shown.length === 0) return null;

	return (
		<Tile index={6} labelledBy="goal-months-heading">
			<TileHeader
				id="goal-months-heading"
				title={m.goal_months_title()}
				aside={m.goal_months_subtitle({
					amount: formatCurrencyRounded(summary.perMonth),
				})}
				className="mb-4"
			/>
			<ChartContainer config={monthsConfig} className="aspect-[4/1] w-full">
				<BarChart
					data={shown}
					margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
				>
					<CartesianGrid vertical={false} />
					<XAxis
						dataKey="label"
						tickLine={false}
						axisLine={false}
						interval="preserveStartEnd"
					/>
					<YAxis tickLine={false} axisLine={false} width={48} />
					<ChartTooltip
						cursor={false}
						content={
							<ChartTooltipContent
								labelFormatter={(_, payload) =>
									payload?.[0]?.payload?.month
										? formatGoalMonth(`${payload[0].payload.month}-01`)
										: ""
								}
							/>
						}
					/>
					<ReferenceLine
						y={summary.perMonth}
						stroke="var(--muted-foreground)"
						strokeDasharray="4 4"
					/>
					<Bar
						dataKey="amount"
						fill="var(--color-amount)"
						radius={[4, 4, 0, 0]}
						maxBarSize={36}
					/>
				</BarChart>
			</ChartContainer>
			<p className="mt-3 text-xs text-muted-foreground">
				{m.goal_months_hint()}
			</p>
		</Tile>
	);
}
