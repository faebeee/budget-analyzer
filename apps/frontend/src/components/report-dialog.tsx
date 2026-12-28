import { useQuery } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useId, useState } from "react";
import { problemsApi } from "#/api/problems";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Label } from "#/components/ui/label";
import { Textarea } from "#/components/ui/textarea";
import {
	issueUrl,
	MAX_DESCRIPTION_LENGTH,
	type Problem,
	reportDetails,
	showReport,
	useShownProblem,
} from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

/** The report dialog, open while `showReport` has a problem to show. */
export function ReportDialog() {
	const problem = useShownProblem();
	return problem && <OpenReportDialog problem={problem} />;
}

function OpenReportDialog({ problem }: { problem: Problem }) {
	const descriptionId = useId();
	const [description, setDescription] = useState("");
	const [failed, setFailed] = useState(false);
	const { data: system, isPending } = useQuery({
		queryKey: ["system-info"],
		queryFn: problemsApi.systemInfo,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});
	const details = reportDetails(problem, system);
	const close = () => showReport(null);

	const openIssue = async () => {
		setFailed(false);
		try {
			await openUrl(issueUrl(problem, details, description));
			close();
		} catch {
			setFailed(true);
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && close()}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>{m.report_title()}</DialogTitle>
					<DialogDescription>{m.report_body()}</DialogDescription>
				</DialogHeader>
				<div className="grid min-w-0 gap-4 text-sm">
					<div className="grid gap-2">
						<Label htmlFor={descriptionId}>{m.report_description()}</Label>
						<Textarea
							id={descriptionId}
							value={description}
							maxLength={MAX_DESCRIPTION_LENGTH}
							placeholder={m.report_description_placeholder()}
							className="max-h-48"
							onChange={(event) => setDescription(event.target.value)}
						/>
						<p className="text-xs text-muted-foreground">
							{m.report_public_hint()}
						</p>
					</div>
					<div className="grid gap-2">
						<p className="font-medium">{m.report_details()}</p>
						<pre className="max-h-48 overflow-y-auto rounded-xl border bg-muted/50 px-4 py-3 text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">
							{problem.title}
							{"\n\n"}
							{details}
						</pre>
					</div>
					{failed && (
						<p role="alert" className="text-destructive">
							{m.report_open_failed()}
						</p>
					)}
				</div>
				<DialogFooter>
					<Button type="button" variant="ghost" onClick={close}>
						{m.category_cancel()}
					</Button>
					<Button type="button" onClick={openIssue} disabled={isPending}>
						{m.report_open()}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
