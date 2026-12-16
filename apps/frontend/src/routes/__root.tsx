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
import { useDatabaseStatus } from "#/hooks/use-vault";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	component: RootComponent,
});

function RootComponent() {
	const { data: status, isPending } = useDatabaseStatus();

	return (
		<>
			{isPending ? null : status?.open ? (
				<SidebarProvider>
					<AppSidebar />
					<SidebarInset>
						<header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
							<SidebarTrigger />
						</header>
						<div className="flex-1">
							<Outlet />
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
