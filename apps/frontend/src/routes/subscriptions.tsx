import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import type { Subscription } from "#/api/insights";
import { AnimatedNumber } from "#/components/animated-number";
import { Notice, Page } from "#/components/page";
import { PageSkeleton } from "#/components/page-skeleton";
import { Tile, TileHeader } from "#/components/tile";
import { Button } from "#/components/ui/button";
import { useSetRecurringIgnored, useSubscriptions } from "#/hooks/use-insights";
import { formatCurrency, formatCurrencyRounded } from "#/lib/format";
import { cadenceLabel, formatShortDate } from "#/lib/insights";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/subscriptions")({
	component: SubscriptionsPage,
});

const UPCOMING_DAYS = 30;
const PERIODS_PER_YEAR = { weekly: 52, monthly: 12, yearly: 1 } as const;

function parseDay(value: string): Date {
	const [y, mo, d] = value.slice(0, 10).split("-").map(Number);
	return new Date(y, mo - 1, d);
}

function today(): Date {
	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

interface PriceRise {
	from: number;
	to: number;
	since: string;
	/** Extra cost per year at the new price. */
	yearly: number;
}

/** The latest price change, if it was a rise within the last year. */
function priceRise(subscription: Subscription): PriceRise | null {
	const history = subscription.priceHistory;
	if (history.length < 2) return null;
	const before = history[history.length - 2];
	const latest = history[history.length - 1];
	const yearAgo = today();
	yearAgo.setFullYear(yearAgo.getFullYear() - 1);
	if (latest.amount <= before.amount || parseDay(latest.date) < yearAgo) {
		return null;
	}
	return {
		from: before.amount,
		to: latest.amount,
		since: latest.date,
		yearly:
			(latest.amount - before.amount) * PERIODS_PER_YEAR[subscription.cadence],
	};
}

function SubscriptionsPage() {
	const { data, isLoading, isError } = useSubscriptions();

	return (
		<Page>
			<header className="rise-in flex flex-col gap-1.5 pb-6">
				<p className="text-sm text-muted-foreground">{m.subs_subtitle()}</p>
				<h1 className="font-display text-[clamp(2rem,4vw,3rem)] leading-[1.05] font-bold tracking-[-0.04em]">
					{m.nav_subscriptions()}
				</h1>
			</header>
			{isLoading ? (
				<PageSkeleton />
			) : isError || !data ? (
				<Notice tone="error">{m.subs_error()}</Notice>
			) : data.length === 0 ? (
				<Notice>{m.subs_empty()}</Notice>
			) : (
				<SubscriptionTiles subscriptions={data} />
			)}
		</Page>
	);
}

function SubscriptionTiles({
	subscriptions,
}: {
	subscriptions: Subscription[];
}) {
	const active = subscriptions.filter((s) => !s.ignored && !s.overdue);
	const stopped = subscriptions.filter((s) => !s.ignored && s.overdue);
	const hidden = subscriptions.filter((s) => s.ignored);
	const yearly = active.reduce((sum, s) => sum + s.yearlyCost, 0);
	const rises = active
		.map((s) => ({ subscription: s, rise: priceRise(s) }))
		.filter(
			(entry): entry is { subscription: Subscription; rise: PriceRise } =>
				entry.rise !== null,
		)
		.sort((a, b) => b.rise.yearly - a.rise.yearly);

	const start = today();
	const end = new Date(start);
	end.setDate(end.getDate() + UPCOMING_DAYS);
	const upcoming = active
		.filter((s) => {
			const next = parseDay(s.nextDate);
			return next <= end;
		})
		.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
	const upcomingTotal = upcoming.reduce((sum, s) => sum + s.lastAmount, 0);

	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-4">
				<Tile
					index={0}
					labelledBy="subs-total-heading"
					className="flex flex-[2_1_22rem] flex-col gap-2 p-7"
				>
					<h2
						id="subs-total-heading"
						className="text-[0.9375rem] font-medium text-muted-foreground"
					>
						{m.subs_per_year()}
					</h2>
					<AnimatedNumber
						value={yearly}
						format={formatCurrencyRounded}
						className="font-figures block text-[clamp(3rem,6vw,5rem)] leading-none font-semibold tracking-[-0.05em]"
					/>
					<p className="mt-auto text-sm text-muted-foreground">
						{m.subs_per_month({
							amount: formatCurrencyRounded(yearly / 12),
							count: active.length,
						})}
					</p>
				</Tile>

				<Tile
					index={1}
					labelledBy="subs-rises-heading"
					className="flex flex-[1_1_18rem] flex-col gap-3"
				>
					<TileHeader
						id="subs-rises-heading"
						title={m.subs_rises_title()}
						aside={
							rises.length > 0
								? m.insights_per_year({
										amount: formatCurrencyRounded(
											rises.reduce((sum, r) => sum + r.rise.yearly, 0),
										),
									})
								: undefined
						}
					/>
					{rises.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							{m.subs_rises_none()}
						</p>
					) : (
						<ul className="flex flex-col gap-2.5">
							{rises.slice(0, 4).map(({ subscription, rise }) => (
								<li
									key={subscription.key}
									className="flex items-baseline justify-between gap-3 text-sm"
								>
									<span className="min-w-0 truncate font-medium">
										{subscription.description}
									</span>
									<span className="font-figures shrink-0 text-expense">
										+{Math.round((rise.to / rise.from - 1) * 100)}%
									</span>
								</li>
							))}
						</ul>
					)}
				</Tile>

				<Tile
					index={2}
					labelledBy="subs-upcoming-heading"
					className="flex flex-[1_1_18rem] flex-col gap-3"
				>
					<TileHeader
						id="subs-upcoming-heading"
						title={m.subs_upcoming_title({ days: UPCOMING_DAYS })}
						aside={formatCurrencyRounded(upcomingTotal)}
					/>
					{upcoming.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							{m.subs_upcoming_none()}
						</p>
					) : (
						<ul className="flex flex-col gap-2.5">
							{upcoming.slice(0, 6).map((s) => (
								<li
									key={s.key}
									className="grid grid-cols-[4rem_minmax(0,1fr)_auto] items-baseline gap-3 text-sm"
								>
									<span className="text-muted-foreground">
										{formatShortDate(s.nextDate)}
									</span>
									<span className="truncate font-medium">{s.description}</span>
									<span className="font-figures">
										{formatCurrency(s.lastAmount)}
									</span>
								</li>
							))}
						</ul>
					)}
				</Tile>
			</div>

			<SubscriptionGroups subscriptions={active} />

			{stopped.length > 0 && (
				<Tile index={5} labelledBy="subs-stopped-heading">
					<TileHeader
						id="subs-stopped-heading"
						title={m.subs_stopped_title()}
						aside={m.subs_stopped_hint()}
						className="mb-3"
					/>
					<SubscriptionTable rows={stopped} variant="stopped" />
				</Tile>
			)}

			{hidden.length > 0 && (
				<Tile index={6} labelledBy="subs-hidden-heading">
					<TileHeader
						id="subs-hidden-heading"
						title={m.subs_hidden_title()}
						aside={m.subs_hidden_hint()}
						className="mb-3"
					/>
					<SubscriptionTable rows={hidden} variant="hidden" />
				</Tile>
			)}
		</div>
	);
}

/** Active subscriptions by category, the most expensive category first. */
function SubscriptionGroups({
	subscriptions,
}: {
	subscriptions: Subscription[];
}) {
	const groups = new Map<string, Subscription[]>();
	for (const s of subscriptions) {
		const name = s.categoryName ?? m.transaction_no_category();
		groups.set(name, [...(groups.get(name) ?? []), s]);
	}
	const sorted = [...groups.entries()]
		.map(([name, rows]) => ({
			name,
			rows,
			yearly: rows.reduce((sum, s) => sum + s.yearlyCost, 0),
		}))
		.sort((a, b) => b.yearly - a.yearly);

	if (sorted.length === 0) {
		return <Notice>{m.subs_none_active()}</Notice>;
	}

	return (
		<>
			{sorted.map((group, index) => {
				const headingId = `subs-group-${index}`;
				return (
					<Tile
						key={group.name}
						index={Math.min(index + 3, 12)}
						labelledBy={headingId}
					>
						<TileHeader
							id={headingId}
							title={group.name}
							aside={m.insights_per_year({
								amount: formatCurrencyRounded(group.yearly),
							})}
							className="mb-3"
						/>
						<SubscriptionTable rows={group.rows} variant="active" />
					</Tile>
				);
			})}
		</>
	);
}

function SubscriptionTable({
	rows,
	variant,
}: {
	rows: Subscription[];
	variant: "active" | "stopped" | "hidden";
}) {
	const setIgnored = useSetRecurringIgnored();

	const toggle = async (subscription: Subscription) => {
		const ignored = !subscription.ignored;
		try {
			await setIgnored.mutateAsync({ key: subscription.key, ignored });
			if (ignored) {
				toast.success(m.subs_hidden_toast({ name: subscription.description }), {
					action: {
						label: m.subs_undo(),
						onClick: () =>
							setIgnored.mutate({ key: subscription.key, ignored: false }),
					},
				});
			}
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	};

	return (
		<div className="overflow-x-auto">
			<table className="w-full min-w-[46rem] border-separate border-spacing-0 text-[0.9375rem]">
				<thead>
					<tr className="text-xs text-muted-foreground">
						<th
							scope="col"
							className="w-[36%] border-b py-2.5 text-left font-medium"
						>
							{m.recurring_name()}
						</th>
						<th
							scope="col"
							className="w-[12%] border-b py-2.5 text-left font-medium"
						>
							{m.recurring_cadence()}
						</th>
						<th
							scope="col"
							className="w-[14%] border-b py-2.5 text-left font-medium"
						>
							{variant === "active" ? m.recurring_next() : m.subs_last_charge()}
						</th>
						<th
							scope="col"
							className="w-[14%] border-b py-2.5 text-right font-medium"
						>
							{m.transaction_amount()}
						</th>
						<th
							scope="col"
							className="w-[14%] border-b py-2.5 text-right font-medium"
						>
							{m.recurring_per_year()}
						</th>
						<th scope="col" className="w-[10%] border-b py-2.5">
							<span className="sr-only">{m.category_actions()}</span>
						</th>
					</tr>
				</thead>
				<tbody>
					{rows.map((s) => {
						const rise = variant === "active" ? priceRise(s) : null;
						return (
							<tr
								key={s.key}
								className={cn(variant !== "active" && "text-muted-foreground")}
							>
								<th
									scope="row"
									className="border-b py-3 pr-4 text-left align-top font-medium"
								>
									<span className="block [overflow-wrap:anywhere]">
										{s.description}
									</span>
									<span className="block text-xs font-normal text-muted-foreground">
										{m.recurring_seen({ count: s.occurrences })}
										{s.priceHistory.length > 1 && (
											<>
												{" · "}
												{s.priceHistory
													.map((p) => formatCurrency(p.amount))
													.join(" → ")}
											</>
										)}
									</span>
								</th>
								<td className="border-b py-3 align-top">
									{cadenceLabel(s.cadence)}
								</td>
								<td className="border-b py-3 align-top whitespace-nowrap">
									{formatShortDate(
										variant === "active" ? s.nextDate : s.lastDate,
									)}
								</td>
								<td className="font-figures border-b py-3 text-right align-top font-semibold whitespace-nowrap">
									{formatCurrency(s.lastAmount)}
									{rise && (
										<span className="mt-0.5 flex items-center justify-end gap-0.5 text-xs font-medium text-expense">
											<ArrowUpRight className="size-3" aria-hidden="true" />
											{m.subs_rise_since({
												percent: Math.round((rise.to / rise.from - 1) * 100),
												date: formatShortDate(rise.since),
											})}
										</span>
									)}
								</td>
								<td className="font-figures border-b py-3 text-right align-top whitespace-nowrap">
									{formatCurrencyRounded(s.yearlyCost)}
								</td>
								<td className="border-b py-2 text-right align-top">
									<Button
										variant="ghost"
										size="icon"
										onClick={() => toggle(s)}
										disabled={setIgnored.isPending}
										aria-label={
											s.ignored
												? m.subs_show_again({ name: s.description })
												: m.subs_hide({ name: s.description })
										}
										title={
											s.ignored
												? m.subs_show_again_short()
												: m.subs_hide_short()
										}
									>
										{s.ignored ? (
											<Eye className="size-4" />
										) : (
											<EyeOff className="size-4" />
										)}
									</Button>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}
