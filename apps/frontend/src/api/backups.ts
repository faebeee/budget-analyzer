import type { DatabaseStatus } from "#/api/vault";
import { call } from "#/lib/api-client";

export interface BackupInfo {
	path: string;
	name: string;
	/** Local time, `YYYY-MM-DDTHH:MM:SS`. */
	createdAt: string;
	size: number;
	/** Made before an update: the newest app version that opens it. */
	appVersion: string | null;
}

export interface BackupStatus {
	enabled: boolean;
	folder: string;
	isDefaultFolder: boolean;
	keep: number;
	/** Newest first. */
	backups: BackupInfo[];
}

export interface UpdateBackupSettingsInput {
	/** `null` goes back to the default folder. */
	folder?: string | null;
	keep?: number;
	enabled?: boolean;
}

export const backupsApi = {
	status: () => call<BackupStatus>("backup_status"),
	backupNow: () => call<BackupInfo>("backup_now"),
	backupIfDue: () => call<BackupInfo | null>("backup_if_due"),
	updateSettings: (input: UpdateBackupSettingsInput) =>
		call<BackupStatus>("update_backup_settings", { input }),
	restore: (backupPath: string) =>
		call<DatabaseStatus>("restore_backup", { backupPath }),
};
