import { Link, useRouterState } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	BarChart3,
	CalendarRange,
	Database,
	Lock,
	type LucideIcon,
	Settings,
	Shapes,
	Upload,
} from "lucide-react";
import { BrandMark } from "#/components/brand-mark";
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "#/components/ui/sidebar";
import { useCloseDatabase } from "#/hooks/use-vault";
import { currentMonth, currentYear } from "#/lib/periods";
import { m } from "#/paraglide/messages";

type NavTarget =
	| "/analytics/monthly"
	| "/analytics/yearly"
	| "/transactions"
	| "/categories"
	| "/import"
	| "/settings"
	| "/database";

interface NavEntry {
	title: () => string;
	to: NavTarget;
	icon: LucideIcon;
	/** The period a page shows, passed up front so the page does not have to
	 * redirect to add it (which would interrupt the page transition). */
	search?: () => Record<string, string>;
}

const analyticsItems: NavEntry[] = [
	{
		title: m.nav_analytics_monthly,
		to: "/analytics/monthly",
		icon: BarChart3,
		search: () => ({ month: currentMonth() }),
	},
	{
		title: m.nav_analytics_yearly,
		to: "/analytics/yearly",
		icon: CalendarRange,
		search: () => ({ year: currentYear() }),
	},
];

const manageItems: NavEntry[] = [
	{
		title: m.nav_transactions,
		to: "/transactions",
		icon: ArrowLeftRight,
		search: () => ({ month: currentMonth() }),
	},
	{ title: m.nav_categories, to: "/categories", icon: Shapes },
	{ title: m.nav_import, to: "/import", icon: Upload },
];

const footerItems: NavEntry[] = [
	{ title: m.nav_settings, to: "/settings", icon: Settings },
	{ title: m.nav_database, to: "/database", icon: Database },
];

function NavItem({ item, pathname }: { item: NavEntry; pathname: string }) {
	const isActive = pathname === item.to || pathname.startsWith(`${item.to}/`);
	const title = item.title();
	return (
		<SidebarMenuItem>
			<SidebarMenuButton
				asChild
				isActive={isActive}
				tooltip={title}
				className="relative"
			>
				<Link to={item.to} search={item.search?.() as never}>
					{/* Only the active item renders the marker, so it glides from
					    the old item to the new one on navigation. */}
					{isActive && (
						<span
							aria-hidden="true"
							className="nav-indicator absolute top-1/2 left-0 h-4 w-[3px] -translate-y-1/2 rounded-full bg-sidebar-primary"
						/>
					)}
					<item.icon />
					<span>{title}</span>
				</Link>
			</SidebarMenuButton>
		</SidebarMenuItem>
	);
}

export function AppSidebar() {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const closeDatabase = useCloseDatabase();

	return (
		<Sidebar variant="inset" collapsible="icon">
			<SidebarHeader>
				<div className="flex items-center gap-2.5 px-1.5 pt-1.5 pb-2">
					<BrandMark className="size-7" />
					<span className="font-display text-[1.0625rem] font-semibold tracking-[-0.02em] group-data-[collapsible=icon]:hidden">
						Budget Analyzer
					</span>
				</div>
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupLabel>{m.nav_group_analytics()}</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{analyticsItems.map((item) => (
								<NavItem key={item.to} item={item} pathname={pathname} />
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
				<SidebarGroup>
					<SidebarGroupLabel>{m.nav_group_manage()}</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{manageItems.map((item) => (
								<NavItem key={item.to} item={item} pathname={pathname} />
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					{footerItems.map((item) => (
						<NavItem key={item.to} item={item} pathname={pathname} />
					))}
					<SidebarMenuItem>
						<SidebarMenuButton
							tooltip={m.vault_lock()}
							onClick={() => closeDatabase.mutate()}
						>
							<Lock />
							<span>{m.vault_lock()}</span>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarFooter>
		</Sidebar>
	);
}
