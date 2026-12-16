import { call } from "#/lib/api-client";

export interface Settings {
	/** Label shown in front of amounts, e.g. "CHF". Empty for none. */
	currency: string;
}

export type UpdateSettingsInput = Partial<Settings>;

export const settingsApi = {
	get: () => call<Settings>("get_settings"),
	update: (input: UpdateSettingsInput) =>
		call<Settings>("update_settings", { input }),
};
