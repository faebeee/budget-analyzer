import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
	type MigrationChoice,
	type PostgresConfig,
	vaultApi,
} from "#/api/vault";
import { getLocale } from "#/paraglide/runtime";

export const databaseStatusQueryKey = ["vault", "status"] as const;
export const recentFilesQueryKey = ["vault", "recent"] as const;

export function useDatabaseStatus() {
	return useQuery({
		queryKey: databaseStatusQueryKey,
		queryFn: vaultApi.status,
		staleTime: Number.POSITIVE_INFINITY,
	});
}

/** Whether the open database is the demo, which has no file. */
export function useIsDemo(): boolean {
	return useDatabaseStatus().data?.demo ?? false;
}

export function useRecentFiles() {
	return useQuery({
		queryKey: recentFilesQueryKey,
		queryFn: vaultApi.recentFiles,
	});
}

/**
 * Opening, creating or locking a database swaps the data underneath every
 * query, so drop all cached data and refetch the vault state.
 */
export function useResetAll() {
	const queryClient = useQueryClient();
	return () => {
		queryClient.removeQueries({
			predicate: (query) => query.queryKey[0] !== "vault",
		});
		queryClient.invalidateQueries({ queryKey: ["vault"] });
	};
}

export function useOpenDatabase() {
	const reset = useResetAll();
	return useMutation({
		mutationFn: ({
			path,
			password,
			remember,
			migrate,
		}: {
			path: string;
			password: string | null;
			remember: boolean;
			migrate?: MigrationChoice;
		}) => vaultApi.open(path, password, remember, migrate),
		onSettled: reset,
	});
}

/** Where backups of a file go, before it is unlocked. */
export function useBackupFolder(path: string) {
	return useQuery({
		queryKey: ["vault", "backup-folder", path] as const,
		queryFn: () => vaultApi.backupFolder(path),
	});
}

export function useCreateDatabase() {
	const reset = useResetAll();
	return useMutation({
		mutationFn: ({
			path,
			password,
			remember,
		}: {
			path: string;
			password: string;
			remember: boolean;
		}) => vaultApi.create(path, password, remember),
		onSettled: reset,
	});
}

/** Opens the demo on the overview, whatever page was open before. */
export function useOpenDemo() {
	const reset = useResetAll();
	const navigate = useNavigate();
	return useMutation({
		mutationFn: async () => {
			await navigate({ to: "/", replace: true });
			return vaultApi.openDemo(getLocale());
		},
		onSettled: reset,
	});
}

export function useCloseDatabase() {
	const reset = useResetAll();
	return useMutation({
		mutationFn: vaultApi.close,
		onSettled: reset,
	});
}

export function useForgetRecentFile() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (path: string) => vaultApi.forgetRecentFile(path),
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: recentFilesQueryKey }),
	});
}

export function useChangePassword() {
	return useMutation({
		mutationFn: ({
			currentPassword,
			newPassword,
		}: {
			currentPassword: string;
			newPassword: string;
		}) => vaultApi.changePassword(currentPassword, newPassword),
	});
}

export function useSetRememberPassword() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			remember,
			password,
		}: {
			remember: boolean;
			password?: string;
		}) => vaultApi.setRememberPassword(remember, password),
		onSettled: () => queryClient.invalidateQueries({ queryKey: ["vault"] }),
	});
}

export function useImportFromPostgres() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (config: PostgresConfig) => vaultApi.importFromPostgres(config),
		onSuccess: () =>
			queryClient.invalidateQueries({
				predicate: (query) => query.queryKey[0] !== "vault",
			}),
	});
}
