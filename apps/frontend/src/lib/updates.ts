/**
 * In-app updates from GitHub releases.
 *
 * The updater plugin downloads `latest.json` from the newest release, and
 * installs only packages signed with the key whose public half is in
 * tauri.conf.json. Only the request for that file leaves the device.
 *
 * Whether to check automatically is a per-device choice, so it is kept in
 * localStorage rather than in the (portable) database, and also applies on
 * the unlock screen.
 */
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { m } from "#/paraglide/messages";

const AUTO_CHECK_KEY = "updates-auto-check";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FIRST_CHECK_DELAY_MS = 5_000;
const TOAST_ID = "app-update";

const listeners = new Set<() => void>();

function readAutoCheck(): boolean {
	try {
		return localStorage.getItem(AUTO_CHECK_KEY) !== "false";
	} catch {
		return true;
	}
}

export function setAutoCheck(enabled: boolean) {
	try {
		localStorage.setItem(AUTO_CHECK_KEY, String(enabled));
	} catch {
		// Storage unavailable: the choice lasts until the app quits.
	}
	for (const listener of listeners) listener();
}

export function useAutoCheck(): boolean {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		readAutoCheck,
		() => true,
	);
}

/** Returns the newer version on offer, or null when this one is current. */
export function checkForUpdate(): Promise<Update | null> {
	return check();
}

let installing = false;

/** Downloads and installs the update, then restarts into the new version. */
export async function installUpdate(update: Update) {
	if (installing) return;
	installing = true;
	let total = 0;
	let received = 0;
	toast.loading(m.app_update_downloading({ percent: "0" }), {
		id: TOAST_ID,
		duration: Number.POSITIVE_INFINITY,
	});
	try {
		await update.downloadAndInstall((event) => {
			if (event.event === "Started") {
				total = event.data.contentLength ?? 0;
			} else if (event.event === "Progress") {
				received += event.data.chunkLength;
				if (total > 0) {
					const percent = Math.min(100, Math.round((received / total) * 100));
					toast.loading(
						m.app_update_downloading({ percent: String(percent) }),
						{
							id: TOAST_ID,
						},
					);
				}
			} else if (event.event === "Finished") {
				toast.loading(m.app_update_restarting(), { id: TOAST_ID });
			}
		});
		await relaunch();
	} catch (error) {
		installing = false;
		toast.error(
			m.app_update_failed({
				error: error instanceof Error ? error.message : String(error),
			}),
			{ id: TOAST_ID, duration: 10_000 },
		);
	}
}

/** Shows the persistent "new version available" notice for this update. */
export function offerUpdate(update: Update) {
	toast.info(m.app_update_available_title({ version: update.version }), {
		id: TOAST_ID,
		description: m.app_update_available_description(),
		duration: Number.POSITIVE_INFINITY,
		action: {
			label: m.app_update_install(),
			onClick: () => void installUpdate(update),
		},
		cancel: { label: m.app_update_later(), onClick: () => {} },
	});
}

const offered = new Set<string>();

/**
 * Checks at launch and once a day while the app is open, when automatic
 * checks are on. Each version is offered once per session; failed checks
 * (offline, no release yet) stay silent. Off in development builds, which
 * an installer must never replace.
 */
export function useUpdateChecker() {
	const autoCheck = useAutoCheck();

	useEffect(() => {
		if (!autoCheck || import.meta.env.DEV) return;
		let cancelled = false;

		const run = async () => {
			try {
				const update = await checkForUpdate();
				if (cancelled || !update || offered.has(update.version)) return;
				offered.add(update.version);
				offerUpdate(update);
			} catch {
				// Offline or no release published yet; try again next time.
			}
		};

		const first = window.setTimeout(run, FIRST_CHECK_DELAY_MS);
		const daily = window.setInterval(run, CHECK_INTERVAL_MS);
		return () => {
			cancelled = true;
			window.clearTimeout(first);
			window.clearInterval(daily);
		};
	}, [autoCheck]);
}
