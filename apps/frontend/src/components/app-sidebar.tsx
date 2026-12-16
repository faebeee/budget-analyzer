import { Link, useRouterState } from "@tanstack/react-router";
import {
	ArrowLeftRight,
	BarChart3,
	CalendarRange,
	Database,
	Lock,
	Shapes,
	Upload,
} from "lucide-react";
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
import { m } from "#/paraglide/messages";

const navItems = [
	{
		title: m.nav_transactions(),
		to: "/transactions" as const,
		icon: ArrowLeftRight,
	},
	{
		title: m.nav_categories(),
		to: "/categories" as const,
		icon: Shapes,
	},
	{
		title: m.nav_import(),
		to: "/import" as const,
		icon: Upload,
	},
];

const analyticsItems = [
	{
		title: m.nav_analytics_monthly(),
		to: "/analytics/monthly" as const,
		icon: BarChart3,
	},
	{
		title: m.nav_analytics_yearly(),
		to: "/analytics/yearly" as const,
		icon: CalendarRange,
	},
];

export function AppSidebar() {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const closeDatabase = useCloseDatabase();

	return (
		<Sidebar collapsible="icon">
			<SidebarHeader>
				<div className="flex items-center gap-2 px-2 py-1.5">
					<span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
						B
					</span>
					<span className="text-sm font-semibold group-data-[collapsible=icon]:hidden">
						Budget Analyzer
					</span>
				</div>
			</SidebarHeader>
			<SidebarContent>
				<SidebarGroup>
					<SidebarGroupLabel>Navigation</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{navItems.map((item) => (
								<SidebarMenuItem key={item.to}>
									<SidebarMenuButton
										asChild
										isActive={
											pathname === item.to || pathname.startsWith(`${item.to}/`)
										}
										tooltip={item.title}
									>
										<Link to={item.to}>
											<item.icon />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>

				<SidebarGroup>
					<SidebarGroupLabel>Analytics</SidebarGroupLabel>
					<SidebarGroupContent>
						<SidebarMenu>
							{analyticsItems.map((item) => (
								<SidebarMenuItem key={item.to}>
									<SidebarMenuButton
										asChild
										isActive={
											pathname === item.to || pathname.startsWith(`${item.to}/`)
										}
										tooltip={item.title}
									>
										<Link to={item.to}>
											<item.icon />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>
			</SidebarContent>
			<SidebarFooter>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							asChild
							isActive={pathname === "/settings"}
							tooltip={m.nav_settings()}
						>
							<Link to="/settings">
								<Database />
								<span>{m.nav_settings()}</span>
							</Link>
						</SidebarMenuButton>
					</SidebarMenuItem>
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
