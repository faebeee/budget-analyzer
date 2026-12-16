import { createFileRoute, redirect } from "@tanstack/react-router";

// The monthly budget is the overview, so the app opens there.
export const Route = createFileRoute("/")({
	beforeLoad: () => {
		throw redirect({ to: "/analytics/monthly", replace: true });
	},
});
