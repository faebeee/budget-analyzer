import { invoke } from "@tauri-apps/api/core";

/** Error kinds returned by the Rust commands (see `src-tauri/src/error.rs`). */
export type ApiErrorKind =
	| "notFound"
	| "badRequest"
	| "locked"
	| "demo"
	| "permissionDenied"
	| "wrongPassword"
	| "migrationRequired"
	| "database"
	| "keychain"
	| "postgres"
	| "io"
	| "other";

export class ApiError extends Error {
	kind: ApiErrorKind;
	/** A code for the cause that never contains user data, if there is one. */
	detail?: string;
	/** The command that failed. */
	command?: string;

	constructor(
		kind: ApiErrorKind,
		message: string,
		origin: { detail?: string; command?: string } = {},
	) {
		super(message);
		this.kind = kind;
		this.detail = origin.detail;
		this.command = origin.command;
		this.name = "ApiError";
	}
}

function isCommandError(
	value: unknown,
): value is { kind: ApiErrorKind; message: string; detail?: string } {
	return (
		typeof value === "object" &&
		value !== null &&
		"kind" in value &&
		"message" in value
	);
}

/** Calls a Tauri command, turning its error payload into an `ApiError`. */
export async function call<T>(
	command: string,
	args?: Record<string, unknown>,
): Promise<T> {
	try {
		return await invoke<T>(command, args);
	} catch (error) {
		if (isCommandError(error)) {
			throw new ApiError(error.kind, error.message, {
				detail: error.detail,
				command,
			});
		}
		throw new ApiError("other", String(error), { command });
	}
}
