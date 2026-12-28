import { call } from "#/lib/api-client";
import type { SystemInfo } from "#/lib/problem-report";

export interface Crash {
	version: string;
	location: string;
}

export const problemsApi = {
	systemInfo: () => call<SystemInfo>("system_info"),
	lastCrash: () => call<Crash | null>("last_crash"),
	clearCrash: () => call<void>("clear_crash"),
};
