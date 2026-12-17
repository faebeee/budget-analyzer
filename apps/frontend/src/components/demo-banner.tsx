import { LogOut } from "lucide-react";
import { Button } from "#/components/ui/button";
import { useCloseDatabase } from "#/hooks/use-vault";
import { m } from "#/paraglide/messages";

/** Shown above every page while the demo is open. */
export function DemoBanner() {
	const closeDatabase = useCloseDatabase();
	return (
		<section
			aria-label={m.demo_label()}
			className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b bg-card px-6 py-1.5 text-sm"
		>
			<p>{m.demo_banner()}</p>
			<Button
				variant="outline"
				size="sm"
				onClick={() => closeDatabase.mutate()}
				disabled={closeDatabase.isPending}
			>
				<LogOut />
				{m.demo_exit()}
			</Button>
		</section>
	);
}
