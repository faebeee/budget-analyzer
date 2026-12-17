import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { backupsApi, type UpdateBackupSettingsInput } from "#/api/backups";
import { useResetAll } from "#/hooks/use-vault";

export const backupStatusQueryKey = ["backups"] as const;

export function useBackupStatus() {
	return useQuery({
		queryKey: backupStatusQueryKey,
		queryFn: backupsApi.status,
	});
}

function useRefreshBackups() {
	const queryClient = useQueryClient();
	return () =>
		queryClient.invalidateQueries({ queryKey: backupStatusQueryKey });
}

export function useBackupNow() {
	const refresh = useRefreshBackups();
	return useMutation({
		mutationFn: backupsApi.backupNow,
		onSettled: refresh,
	});
}

export function useUpdateBackupSettings() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: UpdateBackupSettingsInput) =>
			backupsApi.updateSettings(input),
		onSuccess: (status) =>
			queryClient.setQueryData(backupStatusQueryKey, status),
	});
}

/** Restoring replaces the file and locks it, so every cached query goes. */
export function useRestoreBackup() {
	const reset = useResetAll();
	return useMutation({
		mutationFn: (path: string) => backupsApi.restore(path),
		onSettled: reset,
	});
}
