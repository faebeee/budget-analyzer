import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import {
	Bug,
	Coins,
	Database,
	Download,
	FileUp,
	Palette,
	Tags,
} from "lucide-react";
import { Page, PageHeader } from "#/components/page";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings")({
	component: SettingsLayout,
});

/** The sections, each a page of its own (`settings.*.tsx`). */
const SECTIONS = [
	{
		to: "/settings/appearance",
		icon: Palette,
		title: m.app_settings_appearance_title,
	},
	{
		to: "/settings/currency",
		icon: Coins,
		title: m.app_settings_currency_title,
	},
	{ to: "/settings/category-rules", icon: Tags, title: m.rules_title },
	{
		to: "/settings/import-presets",
		icon: FileUp,
		title: m.import_presets_title,
	},
	{ to: "/settings/database", icon: Database, title: m.nav_database },
	{
		to: "/settings/updates",
		icon: Download,
		title: m.app_settings_updates_title,
	},
	{ to: "/settings/report", icon: Bug, title: m.report_title },
] as const;

function SettingsLayout() {
	return (
		<Page still>
			<PageHeader
				title={m.app_settings_title()}
				description={m.app_settings_subtitle()}
			/>
			<div className="grid items-start gap-6 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-10">
				<nav
					aria-label={m.app_settings_title()}
					className="flex flex-wrap gap-1 md:sticky md:top-6 md:flex-col"
				>
					{SECTIONS.map(({ to, icon: Icon, title }) => (
						<Link
							key={to}
							to={to}
							className="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring"
							activeProps={{ className: "bg-muted text-foreground" }}
							inactiveProps={{
								className:
									"text-muted-foreground hover:bg-muted/60 hover:text-foreground",
							}}
						>
							<Icon className="size-4 shrink-0" aria-hidden="true" />
							{title()}
						</Link>
					))}
				</nav>
				<div data-page className="min-w-0">
					<Outlet />
				</div>
			</div>
		</Page>
	);
}
