import { call } from "#/lib/api-client";

export interface DatabaseStatus {
	open: boolean;
	/** Sample data in memory, without a file (`path` is null). */
	demo: boolean;
	path: string | null;
	hasSavedPassword: boolean;
}

export interface RecentFile {
	path: string;
	name: string;
	exists: boolean;
	hasSavedPassword: boolean;
}

export interface PostgresConfig {
	host: string;
	port: number;
	user: string;
	password: string;
	database: string;
}

export interface PostgresImportResult {
	categories: number;
	transactions: number;
}

export const vaultApi = {
	status: () => call<DatabaseStatus>("database_status"),
	recentFiles: () => call<RecentFile[]>("list_recent_files"),
	forgetRecentFile: (path: string) =>
		call<void>("forget_recent_file", { path }),
	create: (path: string, password: string, remember: boolean) =>
		call<DatabaseStatus>("create_database", { path, password, remember }),
	/** `password: null` unlocks with the password saved in the OS keychain. */
	open: (path: string, password: string | null, remember: boolean) =>
		call<DatabaseStatus>("open_database", {
			input: { path, password, remember },
		}),
	/** Opens sample data in memory, named in the given language. */
	openDemo: (language: "en" | "de") =>
		call<DatabaseStatus>("open_demo", { language }),
	close: () => call<void>("close_database"),
	changePassword: (currentPassword: string, newPassword: string) =>
		call<void>("change_password", { currentPassword, newPassword }),
	setRememberPassword: (remember: boolean, password?: string) =>
		call<DatabaseStatus>("set_remember_password", {
			remember,
			password: password ?? null,
		}),
	importFromPostgres: (config: PostgresConfig) =>
		call<PostgresImportResult>("import_from_postgres", { config }),
};
