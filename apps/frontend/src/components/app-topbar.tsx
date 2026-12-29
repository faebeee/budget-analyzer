import { Link, useRouterState } from "@tanstack/react-router";
import {
	CalendarRange,
	Lock,
	LogOut,
	MoreHorizontal,
	Repeat,
	Search,
	Settings,
	Upload,
} from "lucide-react";
import { BrandMark } from "#/components/brand-mark";
import { Button } from "#/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import { useMonthInsights } from "#/hooks/use-insights";
import { useCloseDatabase, useIsDemo } from "#/hooks/use-vault";
import { runCommand, shortcutFor, shortcutKeys } from "#/lib/commands";
import { buildInsights, useDoneInsights } from "#/lib/insights";
import { currentMonth, currentYear } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

type MainTarget =
	| "/analytics/monthly"
	| "/transactions"
	| "/categories"
	| "/goals"
	| "/insights";

interface MainEntry {
	title: () => string;
	to: MainTarget;
	/** Other paths that belong to this entry (a category's detail page). */
	also?: string;
	/** The period a page shows, passed up front so the page does not have to
	 * redirect to add it (which would interrupt the page transition). */
	search?: () => Record<string, string>;
}

const mainItems: MainEntry[] = [
	{
		title: m.nav_overview,
		to: "/analytics/monthly",
		search: () => ({ month: currentMonth() }),
	},
	{
		title: m.nav_transactions,
		to: "/transactions",
		search: () => ({ month: currentMonth() }),
	},
	{ title: m.nav_categories, to: "/categories", also: "/category/" },
	{ title: m.nav_goals, to: "/goals", also: "/goal/" },
	{
		title: m.nav_insights,
		to: "/insights",
		search: () => ({ month: currentMonth() }),
	},
];

function isActive(pathname: string, item: MainEntry) {
	return (
		pathname === item.to ||
		pathname.startsWith(`${item.to}/`) ||
		(item.also !== undefined && pathname.startsWith(item.also))
	);
}

/** Number of open insights this month, shown on the Insights pill. */
function useInsightCount() {
	const { data } = useMonthInsights(currentMonth());
	const done = useDoneInsights();
	return data
		? buildInsights(data).filter((insight) => !done.has(insight.id)).length
		: 0;
}

/**
 * The app's top bar: the four everyday pages as pills, and the rarer ones
 * (yearly view, subscriptions, settings) in a menu beside them. Importing and
 * searching have buttons of their own.
 */
export function AppTopbar() {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const closeDatabase = useCloseDatabase();
	const isDemo = useIsDemo();
	const insightCount = useInsightCount();

	return (
		<header className="mx-auto flex w-full max-w-[120rem] flex-wrap items-center justify-between gap-4 px-6 py-5 md:px-10">
			<Link
				to="/analytics/monthly"
				search={{ month: currentMonth() }}
				className="flex items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
			>
				<BrandMark className="size-8" animated />
				<span className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em]">
					Budget Analyzer
				</span>
			</Link>

			<nav
				aria-label={m.nav_main()}
				className="flex flex-wrap gap-0.5 rounded-full border bg-card p-1"
			>
				{mainItems.map((item) => {
					const active = isActive(pathname, item);
					const showBadge = item.to === "/insights" && insightCount > 0;
					return (
						<Link
							key={item.to}
							to={item.to}
							search={item.search?.() as never}
							aria-current={active ? "page" : undefined}
							className={cn(
								"relative inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring",
								active
									? "text-background"
									: "text-muted-foreground hover:bg-muted hover:text-foreground",
							)}
						>
							{/* Only the active pill renders the backdrop, so it glides
							    from the old page to the new one on navigation. */}
							{active && (
								<span
									aria-hidden="true"
									className="nav-pill-indicator absolute inset-0 rounded-full bg-foreground"
								/>
							)}
							<span className="relative">{item.title()}</span>
							{showBadge && (
								<span className="font-figures relative inline-grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[0.6875rem] font-bold text-primary-foreground">
									<span className="sr-only">{m.nav_insights_open()}</span>
									{insightCount}
								</span>
							)}
						</Link>
					);
				})}
			</nav>

			<div className="flex items-center gap-2">
				{/* Only the icon in small windows, so everything stays in one row
				    for longer. */}
				<Button
					asChild
					variant="outline"
					className="h-11 min-w-11 gap-2 rounded-full bg-card px-3 min-[70rem]:px-4"
				>
					<Link
						to="/import"
						title={m.shortcut_import()}
						activeProps={{ className: "border-foreground" }}
					>
						<Upload />
						<span className="sr-only min-[70rem]:not-sr-only">
							{m.nav_import()}
						</span>
					</Link>
				</Button>
				<Button
					variant="outline"
					className="h-11 gap-2 rounded-full bg-card px-4 text-muted-foreground"
					onClick={() => runCommand("command-menu")}
				>
					<Search />
					<span className="sr-only md:not-sr-only">{m.cmd_open()}</span>
					<kbd className="font-figures hidden rounded-md border bg-muted px-1.5 text-xs md:inline">
						{shortcutKeys(
							shortcutFor("command-menu") ?? {
								command: "command-menu",
								key: "k",
								label: m.cmd_open,
							},
						).join("")}
					</kbd>
				</Button>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="outline"
							size="icon"
							className="size-11 rounded-full bg-card"
							aria-label={m.nav_more()}
						>
							<MoreHorizontal />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem asChild>
							<Link to="/analytics/yearly" search={{ year: currentYear() }}>
								<CalendarRange />
								{m.nav_analytics_yearly()}
							</Link>
						</DropdownMenuItem>
						<DropdownMenuItem asChild>
							<Link to="/subscriptions">
								<Repeat />
								{m.nav_subscriptions()}
							</Link>
						</DropdownMenuItem>
						<DropdownMenuItem asChild>
							<Link to="/search">
								<Search />
								{m.nav_search()}
							</Link>
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem asChild>
							<Link to="/settings/appearance">
								<Settings />
								{m.nav_settings()}
							</Link>
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem onSelect={() => closeDatabase.mutate()}>
							{isDemo ? <LogOut /> : <Lock />}
							{isDemo ? m.demo_exit() : m.vault_lock()}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</header>
	);
}
