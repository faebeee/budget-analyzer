import { useEffect, useState } from "react";
import { z } from "zod";
import { type Category, CategoryType } from "#/api/categories";
import type { CreateGoalInput, Goal } from "#/api/goals";
import { formatDuration, formatGoalDate } from "#/components/goal-parts";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { formatCurrency } from "#/lib/format";
import {
	addMonths,
	DURATION_PRESETS,
	monthsBetween,
	parseDate,
	plannedPerMonth,
	toIsoDate,
} from "#/lib/goals";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NO_CATEGORY = "none";

const goalFormSchema = z
	.object({
		name: z.string().trim().min(1, m.goal_name_required()),
		target: z
			.number({ error: m.goal_target_invalid() })
			.gt(0, m.goal_target_invalid()),
		startingAmount: z
			.number({ error: m.goal_starting_invalid() })
			.min(0, m.goal_starting_invalid()),
		categoryId: z.number().nullable(),
		startDate: z.string().regex(DATE, m.goal_date_invalid()),
		targetDate: z.string().regex(DATE, m.goal_date_invalid()),
	})
	.refine((values) => values.targetDate > values.startDate, {
		path: ["targetDate"],
		message: m.goal_date_invalid(),
	});

export type GoalFormValues = CreateGoalInput;

/** The preset a target date matches, counted from the start date. */
function matchingPreset(startDate: string, targetDate: string) {
	if (!DATE.test(startDate) || !DATE.test(targetDate)) return null;
	const start = parseDate(startDate);
	return (
		DURATION_PRESETS.find(
			(months) => toIsoDate(addMonths(start, months)) === targetDate,
		) ?? null
	);
}

export function GoalFormDialog({
	open,
	onOpenChange,
	goal,
	categories,
	onSubmit,
	isSubmitting,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	goal?: Goal | null;
	categories: Category[];
	onSubmit: (values: GoalFormValues) => Promise<void> | void;
	isSubmitting?: boolean;
}) {
	const [name, setName] = useState("");
	const [target, setTarget] = useState("");
	const [startingAmount, setStartingAmount] = useState("");
	const [categoryId, setCategoryId] = useState(NO_CATEGORY);
	const [startDate, setStartDate] = useState("");
	const [targetDate, setTargetDate] = useState("");
	const [custom, setCustom] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});

	useEffect(() => {
		if (!open) return;
		const today = toIsoDate(new Date());
		const start = goal?.startDate ?? today;
		const end = goal?.targetDate ?? toIsoDate(addMonths(parseDate(start), 12));
		setName(goal?.name ?? "");
		setTarget(goal ? String(goal.target) : "");
		setStartingAmount(goal ? String(goal.startingAmount) : "");
		setCategoryId(goal?.category ? String(goal.category.id) : NO_CATEGORY);
		setStartDate(start);
		setTargetDate(end);
		setCustom(matchingPreset(start, end) === null);
		setErrors({});
	}, [open, goal]);

	const preset = custom ? null : matchingPreset(startDate, targetDate);

	const changeStart = (value: string) => {
		setStartDate(value);
		// A preset is a duration, so it moves along with the start.
		if (preset !== null && DATE.test(value)) {
			setTargetDate(toIsoDate(addMonths(parseDate(value), preset)));
		}
	};

	const choosePreset = (months: number) => {
		setCustom(false);
		if (DATE.test(startDate)) {
			setTargetDate(toIsoDate(addMonths(parseDate(startDate), months)));
		}
	};

	// The live preview: what this asks for each month.
	const targetValue = Number(target);
	const startingValue = Number(startingAmount) || 0;
	const datesValid =
		DATE.test(startDate) && DATE.test(targetDate) && targetDate > startDate;
	const preview =
		target !== "" && targetValue > 0 && datesValid
			? {
					perMonth: plannedPerMonth(
						targetValue,
						startingValue,
						parseDate(startDate),
						parseDate(targetDate),
					),
					months: monthsBetween(parseDate(startDate), parseDate(targetDate)),
				}
			: null;

	const handleSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		const result = goalFormSchema.safeParse({
			name,
			target: target === "" ? Number.NaN : Number(target),
			startingAmount: startingAmount === "" ? 0 : Number(startingAmount),
			categoryId: categoryId === NO_CATEGORY ? null : Number(categoryId),
			startDate,
			targetDate,
		});
		if (!result.success) {
			const fieldErrors: Record<string, string> = {};
			for (const issue of result.error.issues) {
				const key = issue.path[0];
				if (typeof key === "string" && !fieldErrors[key]) {
					fieldErrors[key] = issue.message;
				}
			}
			setErrors(fieldErrors);
			return;
		}
		await onSubmit(result.data);
	};

	const expense = categories.filter((c) => c.type === CategoryType.Expense);
	const income = categories.filter((c) => c.type === CategoryType.Income);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-lg">
				<form onSubmit={handleSubmit}>
					<DialogHeader>
						<DialogTitle>{goal ? m.goal_edit() : m.goal_new()}</DialogTitle>
						<DialogDescription>{m.goal_form_description()}</DialogDescription>
					</DialogHeader>

					<div className="grid gap-4 py-4">
						<div className="grid gap-2">
							<Label htmlFor="goal-name">{m.goal_name()}</Label>
							<Input
								id="goal-name"
								value={name}
								placeholder={m.goal_name_placeholder()}
								onChange={(event) => setName(event.target.value)}
								aria-invalid={Boolean(errors.name)}
								autoFocus
							/>
							{errors.name && (
								<p className="text-sm text-destructive">{errors.name}</p>
							)}
						</div>

						<div className="grid gap-4 sm:grid-cols-2">
							<div className="grid content-start gap-2">
								<Label htmlFor="goal-target">{m.goal_target()}</Label>
								<Input
									id="goal-target"
									type="number"
									step="0.01"
									min="0"
									inputMode="decimal"
									value={target}
									onChange={(event) => setTarget(event.target.value)}
									aria-invalid={Boolean(errors.target)}
								/>
								{errors.target && (
									<p className="text-sm text-destructive">{errors.target}</p>
								)}
							</div>
							<div className="grid content-start gap-2">
								<Label htmlFor="goal-starting">{m.goal_starting()}</Label>
								<Input
									id="goal-starting"
									type="number"
									step="0.01"
									min="0"
									inputMode="decimal"
									placeholder="0"
									value={startingAmount}
									onChange={(event) => setStartingAmount(event.target.value)}
									aria-invalid={Boolean(errors.startingAmount)}
									aria-describedby="goal-starting-hint"
								/>
								<p
									id="goal-starting-hint"
									className="text-xs text-muted-foreground"
								>
									{errors.startingAmount ? (
										<span className="text-destructive">
											{errors.startingAmount}
										</span>
									) : (
										m.goal_starting_hint()
									)}
								</p>
							</div>
						</div>

						<div className="grid gap-2">
							<Label htmlFor="goal-category">{m.goal_category()}</Label>
							<Select value={categoryId} onValueChange={setCategoryId}>
								<SelectTrigger
									id="goal-category"
									className="w-full"
									aria-describedby="goal-category-hint"
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NO_CATEGORY}>
										{m.goal_category_none()}
									</SelectItem>
									{expense.length > 0 && (
										<>
											<SelectSeparator />
											<SelectGroup>
												<SelectLabel>{m.category_type_expense()}</SelectLabel>
												{expense.map((category) => (
													<SelectItem
														key={category.id}
														value={String(category.id)}
													>
														{category.name}
													</SelectItem>
												))}
											</SelectGroup>
										</>
									)}
									{income.length > 0 && (
										<>
											<SelectSeparator />
											<SelectGroup>
												<SelectLabel>{m.category_type_income()}</SelectLabel>
												{income.map((category) => (
													<SelectItem
														key={category.id}
														value={String(category.id)}
													>
														{category.name}
													</SelectItem>
												))}
											</SelectGroup>
										</>
									)}
								</SelectContent>
							</Select>
							<p
								id="goal-category-hint"
								className="text-xs text-muted-foreground"
							>
								{m.goal_category_hint()}
							</p>
						</div>

						<fieldset className="grid gap-2">
							<legend className="mb-2 text-sm leading-none font-medium">
								{m.goal_when()}
							</legend>
							<div className="flex flex-wrap gap-2">
								{DURATION_PRESETS.map((months) => (
									<PresetChip
										key={months}
										selected={preset === months}
										onClick={() => choosePreset(months)}
									>
										{formatDuration(months)}
									</PresetChip>
								))}
								<PresetChip
									selected={preset === null}
									onClick={() => setCustom(true)}
								>
									{m.goal_preset_custom()}
								</PresetChip>
							</div>
							<div className="mt-1 grid gap-4 sm:grid-cols-2">
								<div className="grid content-start gap-2">
									<Label
										htmlFor="goal-start"
										className="text-xs text-muted-foreground"
									>
										{m.goal_start_date()}
									</Label>
									<Input
										id="goal-start"
										type="date"
										value={startDate}
										onChange={(event) => changeStart(event.target.value)}
										aria-invalid={Boolean(errors.startDate)}
									/>
								</div>
								<div className="grid content-start gap-2">
									<Label
										htmlFor="goal-target-date"
										className="text-xs text-muted-foreground"
									>
										{m.goal_target_date()}
									</Label>
									<Input
										id="goal-target-date"
										type="date"
										value={targetDate}
										min={startDate || undefined}
										onChange={(event) => {
											setCustom(true);
											setTargetDate(event.target.value);
										}}
										aria-invalid={Boolean(errors.targetDate)}
									/>
									{errors.targetDate && (
										<p className="text-sm text-destructive">
											{errors.targetDate}
										</p>
									)}
								</div>
							</div>
						</fieldset>

						<output
							aria-live="polite"
							className="rounded-xl bg-muted px-4 py-3 text-sm"
						>
							{preview === null ? (
								<span className="text-muted-foreground">
									{m.goal_preview_empty()}
								</span>
							) : preview.perMonth === 0 ? (
								m.goal_preview_done()
							) : (
								<>
									<span className="font-figures block text-xl font-semibold tracking-[-0.02em]">
										{m.goal_per_month({
											amount: formatCurrency(preview.perMonth),
										})}
									</span>
									<span className="text-muted-foreground">
										{m.goal_preview({
											duration: formatDuration(preview.months),
											date: formatGoalDate(targetDate),
										})}
									</span>
								</>
							)}
						</output>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isSubmitting}
						>
							{m.category_cancel()}
						</Button>
						<Button type="submit" disabled={isSubmitting}>
							{m.category_save()}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function PresetChip({
	selected,
	onClick,
	children,
}: {
	selected: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={onClick}
			className={cn(
				"inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm transition-colors",
				selected
					? "border-transparent bg-foreground font-medium text-background"
					: "bg-card text-muted-foreground hover:text-foreground",
			)}
		>
			{children}
		</button>
	);
}
