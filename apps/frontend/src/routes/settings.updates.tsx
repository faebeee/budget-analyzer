import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { getVersion } from "@tauri-apps/api/app";
import type { Update } from "@tauri-apps/plugin-updater";
import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Label } from "#/components/ui/label";
import { Switch } from "#/components/ui/switch";
import {
	checkForUpdate,
	installUpdate,
	offerUpdate,
	setAutoCheck,
	useAutoCheck,
} from "#/lib/updates";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/updates")({
	component: UpdatesCard,
});

type CheckState =
	| { status: "idle" }
	| { status: "checking" }
	| { status: "current" }
	| { status: "available"; update: Update }
	| { status: "failed"; error: string };

function UpdatesCard() {
	const autoCheck = useAutoCheck();
	const switchId = useId();
	const hintId = useId();
	const [state, setState] = useState<CheckState>({ status: "idle" });
	const { data: version } = useQuery({
		queryKey: ["app-version"],
		queryFn: getVersion,
		staleTime: Number.POSITIVE_INFINITY,
	});

	const checkNow = async () => {
		setState({ status: "checking" });
		try {
			const update = await checkForUpdate();
			if (update) {
				setState({ status: "available", update });
				offerUpdate(update);
			} else {
				setState({ status: "current" });
			}
		} catch (error) {
			setState({
				status: "failed",
				error: error instanceof Error ? error.message : String(error),
			});
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.app_settings_updates_title()}</CardTitle>
				<CardDescription>{m.app_settings_updates_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<div className="flex items-start gap-3">
					<Switch
						id={switchId}
						checked={autoCheck}
						onCheckedChange={setAutoCheck}
						aria-describedby={hintId}
						className="mt-0.5"
					/>
					<div className="grid gap-1">
						<Label htmlFor={switchId}>
							{m.app_settings_updates_auto_label()}
						</Label>
						<p id={hintId} className="text-xs text-muted-foreground">
							{m.app_settings_updates_auto_hint()}
						</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
					{state.status === "available" ? (
						<Button onClick={() => void installUpdate(state.update)}>
							{m.app_update_install()}
						</Button>
					) : (
						<Button
							variant="outline"
							onClick={checkNow}
							disabled={state.status === "checking"}
						>
							{state.status === "checking" && (
								<Loader2 className="animate-spin" aria-hidden />
							)}
							{state.status === "checking"
								? m.app_settings_updates_checking()
								: m.app_settings_updates_check()}
						</Button>
					)}
					<p className="text-sm text-muted-foreground" aria-live="polite">
						{state.status === "current" && m.app_settings_updates_current()}
						{state.status === "available" &&
							m.app_settings_updates_available({
								version: state.update.version,
							})}
						{state.status === "failed" &&
							m.app_settings_updates_check_failed({ error: state.error })}
						{(state.status === "idle" || state.status === "checking") &&
							version &&
							m.app_settings_updates_version({ version })}
					</p>
				</div>
			</CardContent>
		</Card>
	);
}
