import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { backupsApi } from "#/api/backups";
import { backupStatusQueryKey } from "#/hooks/use-backups";
import { errorMessage, toastError } from "#/lib/error-toast";
import { m } from "#/paraglide/messages";

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * While the database is open: makes the daily backup when one is due, at
 * unlock and then hourly (the backend decides whether it's due). A failure
 * is reported once per session, not every hour.
 */
export function useAutoBackup() {
	const queryClient = useQueryClient();

	useEffect(() => {
		let reported = false;
		let cancelled = false;
		const run = async () => {
			try {
				const made = await backupsApi.backupIfDue();
				if (made && !cancelled) {
					queryClient.invalidateQueries({ queryKey: backupStatusQueryKey });
				}
			} catch (error) {
				if (reported || cancelled) return;
				reported = true;
				toastError(error, m.backup_auto_failed({ error: errorMessage(error) }));
			}
		};
		void run();
		const timer = window.setInterval(run, CHECK_INTERVAL_MS);
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [queryClient]);
}
