import { createFileRoute } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { showReport, USER_PROBLEM } from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/report")({
	component: ReportCard,
});

function ReportCard() {
	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.report_title()}</CardTitle>
				<CardDescription>{m.app_settings_report_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent>
				<Button variant="outline" onClick={() => showReport(USER_PROBLEM)}>
					{m.app_settings_report_action()}
				</Button>
			</CardContent>
		</Card>
	);
}
