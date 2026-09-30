import { createFileRoute, Link } from "@tanstack/react-router";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
	return (
		<div className="p-8">
			<h1 className="text-2xl font-semibold">Budget Analyzer</h1>
			<p className="mt-2 text-muted-foreground">
				Track your spending, assign categories to your transactions, and set
				monthly budgets.
			</p>
			<Link
				to="/categories"
				className="mt-6 inline-block rounded-md border bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
			>
				{m.nav_categories()}
			</Link>
		</div>
	);
}
