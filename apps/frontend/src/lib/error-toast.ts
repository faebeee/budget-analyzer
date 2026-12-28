import { toast } from "sonner";
import {
	isUnexpected,
	problemFromError,
	showReport,
} from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

/** One notice at a time, however many things fail for the same reason. */
export const PROBLEM_TOAST_ID = "problem";

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The "Report" button for an error. */
export function reportAction(error: unknown) {
	// Now, as the user may be on another page by the time they click.
	const problem = problemFromError(error);
	return { label: m.report_action(), onClick: () => showReport(problem) };
}

/** Shows an error, with a "Report" button unless it is an expected one. */
export function toastError(error: unknown, message = errorMessage(error)) {
	if (isUnexpected(error)) {
		toast.error(message, {
			id: PROBLEM_TOAST_ID,
			duration: 15_000,
			action: reportAction(error),
		});
	} else {
		toast.error(message);
	}
}

/** For errors shown elsewhere: only adds the notice to report them. */
export function offerReport(error: unknown) {
	if (isUnexpected(error)) toastError(error);
}
