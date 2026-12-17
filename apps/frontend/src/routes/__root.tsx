import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { AppTopbar } from "#/components/app-topbar";
import { CommandCenter } from "#/components/command-center";
import { CsvDropZone } from "#/components/csv-drop-zone";
import { Toaster } from "#/components/ui/sonner";
import { UnlockScreen } from "#/components/unlock-screen";
import { useAutoBackup } from "#/hooks/use-auto-backup";
import { useSettings } from "#/hooks/use-settings";
import { useDatabaseStatus } from "#/hooks/use-vault";
import { setCurrencyLabel } from "#/lib/format";
import { useUpdateChecker } from "#/lib/updates";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	component: RootComponent,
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

/** Everything that runs only while a database is open. */
function OpenDatabaseServices() {
	useAutoBackup();
	return (
		<>
			<CommandCenter />
			<CsvDropZone />
		</>
	);
}

function RootComponent() {
	const { data: status, isPending } = useDatabaseStatus();
	useUpdateChecker();

	return (
		<>
			{isPending ? null : status?.open ? (
				<div className="flex min-h-svh flex-col">
					<AppTopbar />
					<main className="flex-1">
						<SettingsGate />
					</main>
					<OpenDatabaseServices />
				</div>
			) : (
				<UnlockScreen />
			)}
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
