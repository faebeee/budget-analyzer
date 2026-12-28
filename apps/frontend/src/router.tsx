import {
	createRouter as createTanStackRouter,
	type ParsedLocation,
} from "@tanstack/react-router";
import { ErrorScreen } from "./components/error-screen";
import { getContext } from "./integrations/tanstack-query/root-provider";
import { routeTree } from "./routeTree.gen";

/** The month (`2026-12`) or year (`2026`) a page is showing, if any. */
function periodOf(location: ParsedLocation): string | undefined {
	const search = location.search as Record<string, unknown>;
	const period = search.month ?? search.year;
	return typeof period === "string" ? period : undefined;
}

/**
 * Picks the animation for a navigation (see motion.css): a new page rises in,
 * a newer or older period slides in from the side it lies on, and anything
 * else (filters, redirects) changes without animation.
 */
function viewTransitionTypes({
	fromLocation,
	toLocation,
}: {
	fromLocation?: ParsedLocation;
	toLocation: ParsedLocation;
}): string[] | false {
	if (!fromLocation) return false;
	if (fromLocation.pathname !== toLocation.pathname) return ["page"];
	const from = periodOf(fromLocation);
	const to = periodOf(toLocation);
	if (!from || !to || from === to) return false;
	// Both formats sort chronologically as strings.
	return [to > from ? "period-next" : "period-prev"];
}

export function getRouter() {
	const context = getContext();

	return createTanStackRouter({
		routeTree,
		context,
		defaultErrorComponent: ErrorScreen,
		scrollRestoration: true,
		defaultPreload: "intent",
		defaultPreloadStaleTime: 0,
		defaultViewTransition: { types: viewTransitionTypes },
	});
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
