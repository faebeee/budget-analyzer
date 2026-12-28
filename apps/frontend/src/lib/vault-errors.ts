import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

/** What went wrong while opening or creating a database file. */
export function vaultErrorMessage(error: unknown): string {
	if (error instanceof ApiError && error.kind === "wrongPassword") {
		return m.vault_wrong_password();
	}
	if (error instanceof ApiError && error.kind === "permissionDenied") {
		return m.vault_permission_denied();
	}
	return error instanceof Error ? error.message : String(error);
}
