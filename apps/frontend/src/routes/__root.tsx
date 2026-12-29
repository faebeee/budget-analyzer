import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { AppTopbar } from "#/components/app-topbar";
import { CommandCenter } from "#/components/command-center";
import { CsvDropZone } from "#/components/csv-drop-zone";
import { DemoBanner } from "#/components/demo-banner";
import { RootErrorScreen } from "#/components/error-screen";
import { ReportDialog } from "#/components/report-dialog";
import { Toaster } from "#/components/ui/sonner";
import { UnlockScreen } from "#/components/unlock-screen";
import { useAutoBackup } from "#/hooks/use-auto-backup";
import { useProblemNotices } from "#/hooks/use-problem-notices";
import { useSettings } from "#/hooks/use-settings";
import { useDatabaseStatus } from "#/hooks/use-vault";
import { setCurrencyLabel } from "#/lib/format";
import { useDoneInsightsScope } from "#/lib/insights";
import { useUpdateChecker } from "#/lib/updates";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	component: RootComponent,
	errorComponent: RootErrorScreen,
});

/**
 * Applies display settings before any page renders. Pages are re-mounted when
 * the currency changes so every formatted amount picks up the new label.
 */
function SettingsGate() {
	const { data: settings, isPending } = useSettings();
	if (isPending) return null;
	const currency = settings?.currency ?? "";
	setCurrencyLabel(currency);
	return <Outlet key={currency} />;
}

function AutoBackup() {
	useAutoBackup();
	return null;
}

/** Everything that runs only while a database is open. */
function OpenDatabaseServices({ demo }: { demo: boolean }) {
	return (
		<>
			{!demo && <AutoBackup />}
			<CommandCenter />
		</>
	);
}

function RootComponent() {
	const { data: status, isPending } = useDatabaseStatus();
	useUpdateChecker();
	useProblemNotices();
	useDoneInsightsScope(status?.demo ?? false);

	return (
		<>
			{isPending ? null : status?.open ? (
				<div className="flex min-h-svh flex-col">
					{status.demo && <DemoBanner />}
					<AppTopbar />
					<main className="flex-1">
						<SettingsGate />
					</main>
					<OpenDatabaseServices demo={status.demo} />
				</div>
			) : (
				<UnlockScreen />
			)}
			{!isPending && <CsvDropZone locked={!status?.open} />}
			<ReportDialog />
			<Toaster />
			{import.meta.env.DEV && (
				<TanStackDevtools
					config={{
						position: "bottom-right",
					}}
					plugins={[
						{
							name: "Tanstack Router",
							render: <TanStackRouterDevtoolsPanel />,
						},
						TanStackQueryDevtools,
					]}
				/>
			)}
		</>
	);
}
