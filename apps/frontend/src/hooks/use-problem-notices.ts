import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";
import { toast } from "sonner";
import { problemsApi } from "#/api/problems";
import { toastError } from "#/lib/error-toast";
import { problemFromCrash, showReport } from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

/** Part of normal page transitions, not a problem. */
const HARMLESS = ["AbortError", "InvalidStateError", "TimeoutError"];

async function offerCrashReport() {
	const crash = await problemsApi.lastCrash().catch(() => null);
	if (!crash) return;
	const clear = () => void problemsApi.clearCrash().catch(() => {});
	toast.error(m.report_crash_title(), {
		id: "crash",
		description: m.report_crash_body(),
		duration: Number.POSITIVE_INFINITY,
		action: {
			label: m.report_action(),
			onClick: () => {
				clear();
				showReport(problemFromCrash(crash));
			},
		},
		cancel: { label: m.report_dismiss(), onClick: clear },
		onDismiss: clear,
	});
}

/**
 * Offers to report crashes of the backend (from now or the last run, see
 * crash.rs) and errors that no other code handles.
 */
export function useProblemNotices() {
	useEffect(() => {
		void offerCrashReport();
		const listening = listen("crash", () => void offerCrashReport());
		// Without Tauri (e.g. a browser preview) there is nothing to hear.
		listening.catch(() => {});

		const report = (error: unknown) => {
			if (!(error instanceof Error) || HARMLESS.includes(error.name)) return;
			toastError(error, m.report_unexpected());
		};
		const onError = (event: ErrorEvent) => report(event.error);
		const onRejection = (event: PromiseRejectionEvent) => report(event.reason);
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
		return () => {
			listening.then((stop) => stop()).catch(() => {});
			window.removeEventListener("error", onError);
			window.removeEventListener("unhandledrejection", onRejection);
		};
	}, []);
}
