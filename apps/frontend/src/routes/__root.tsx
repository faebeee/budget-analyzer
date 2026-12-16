import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { AppSidebar } from "#/components/app-sidebar";
import {
	SidebarInset,
	SidebarProvider,
	SidebarTrigger,
} from "#/components/ui/sidebar";
import { Toaster } from "#/components/ui/sonner";
import { UnlockScreen } from "#/components/unlock-screen";
import { useSettings } from "#/hooks/use-settings";
import { useDatabaseStatus } from "#/hooks/use-vault";
import { setCurrencyLabel } from "#/lib/format";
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

function RootComponent() {
	const { data: status, isPending } = useDatabaseStatus();

	return (
		<>
			{isPending ? null : status?.open ? (
				<SidebarProvider>
					<AppSidebar />
					<SidebarInset>
						<header className="flex h-12 shrink-0 items-center px-3">
							<SidebarTrigger className="text-muted-foreground" />
						</header>
						<div className="flex-1">
							<SettingsGate />
						</div>
					</SidebarInset>
				</SidebarProvider>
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
