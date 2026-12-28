import { useQueryClient } from "@tanstack/react-query";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { ReportDialog } from "#/components/report-dialog";
import { Button } from "#/components/ui/button";
import { problemFromError, showReport } from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

/** Shown in place of a page that crashed. */
export function ErrorScreen({ error, reset }: ErrorComponentProps) {
	const router = useRouter();
	const queryClient = useQueryClient();
	const retry = () => {
		// The data may be what the page tripped over, so load it again.
		queryClient.removeQueries({ type: "inactive" });
		void queryClient.invalidateQueries();
		reset();
		void router.invalidate();
	};

	return (
		<div
			role="alert"
			className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center"
		>
			<h1 className="text-xl font-semibold">{m.report_page_title()}</h1>
			<p className="text-sm text-muted-foreground">{m.report_page_body()}</p>
			<div className="flex flex-wrap justify-center gap-2">
				<Button onClick={retry}>{m.report_retry()}</Button>
				<Button
					variant="outline"
					onClick={() => showReport(problemFromError(error, "Page crash"))}
				>
					{m.report_on_github()}
				</Button>
			</div>
		</div>
	);
}

/** When even the frame around the pages crashed, and its dialogs with it. */
export function RootErrorScreen(props: ErrorComponentProps) {
	return (
		<>
			<ErrorScreen {...props} />
			<ReportDialog />
		</>
	);
}
