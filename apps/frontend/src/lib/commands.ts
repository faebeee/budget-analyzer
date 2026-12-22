/**
 * App-wide commands, reachable three ways: keyboard shortcuts, the macOS
 * menu bar (which sends the same ids as `menu` events, see lib.rs), and the
 * command menu. `CommandCenter` registers the one handler that runs them.
 */
import { m } from "#/paraglide/messages";

export type CommandId =
	| "go-overview"
	| "go-transactions"
	| "go-categories"
	| "go-insights"
	| "go-subscriptions"
	| "go-goals"
	| "search"
	| "command-menu"
	| "shortcuts"
	| "new-transaction"
	| "import"
	| "backup"
	| "lock"
	| "settings";

export const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export interface Shortcut {
	command: CommandId;
	/** `KeyboardEvent.key`, lower-case for letters. */
	key: string;
	shift?: boolean;
	label: () => string;
}

/** Every shortcut uses ⌘ on macOS and Ctrl elsewhere. */
export const SHORTCUTS: Shortcut[] = [
	{ command: "command-menu", key: "k", label: m.shortcut_command_menu },
	{ command: "search", key: "f", label: m.shortcut_search },
	{ command: "new-transaction", key: "n", label: m.shortcut_new_transaction },
	{ command: "import", key: "i", label: m.shortcut_import },
	{ command: "go-overview", key: "1", label: m.nav_overview },
	{ command: "go-transactions", key: "2", label: m.nav_transactions },
	{ command: "go-categories", key: "3", label: m.nav_categories },
	{ command: "go-insights", key: "4", label: m.nav_insights },
	{ command: "go-subscriptions", key: "5", label: m.nav_subscriptions },
	{ command: "go-goals", key: "6", label: m.nav_goals },
	{ command: "settings", key: ",", label: m.nav_settings },
	{ command: "backup", key: "b", shift: true, label: m.shortcut_backup },
	{ command: "lock", key: "l", label: m.vault_lock },
	{ command: "shortcuts", key: "/", label: m.shortcut_help },
];

const MOD = isMac ? "⌘" : "Ctrl";
const SHIFT = isMac ? "⇧" : "Shift";
export const ALT = isMac ? "⌥" : "Alt";

/** The keys to show for a shortcut, one entry per key cap. */
export function shortcutKeys(shortcut: Shortcut): string[] {
	return [
		MOD,
		...(shortcut.shift ? [SHIFT] : []),
		shortcut.key.length === 1 ? shortcut.key.toUpperCase() : shortcut.key,
	];
}

export function shortcutFor(command: CommandId): Shortcut | undefined {
	return SHORTCUTS.find((shortcut) => shortcut.command === command);
}

/** The shortcut a key press triggers, if any. */
export function matchShortcut(event: KeyboardEvent): Shortcut | undefined {
	const mod = isMac ? event.metaKey : event.ctrlKey;
	if (!mod || event.altKey) return undefined;
	// Letters and digits by their key, so Shift doesn't change them. Symbols
	// by the character typed, since layouts put them on different keys (on
	// a Swiss keyboard "/" is Shift+7), so Shift doesn't count for them.
	const letterOrDigit = /^(Key[A-Z]|Digit[0-9])$/.test(event.code);
	const key = letterOrDigit
		? event.code.replace(/^(Key|Digit)/, "").toLowerCase()
		: event.key;
	return SHORTCUTS.find(
		(shortcut) =>
			shortcut.key === key &&
			(!letterOrDigit || Boolean(shortcut.shift) === event.shiftKey),
	);
}

/** Whether keys typed now are meant as text (or for an open menu). */
export function isTyping(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return (
		target.isContentEditable ||
		target.closest(
			"input, textarea, select, [role='listbox'], [role='menu'], [role='combobox']",
		) !== null
	);
}

/** Whether a dialog or popup is open, which owns the keyboard. */
export function isOverlayOpen(): boolean {
	return (
		document.querySelector(
			"[role='dialog'], [role='alertdialog'], [role='listbox'], [role='menu']",
		) !== null
	);
}

type Handler = (command: CommandId) => void;
let handler: Handler | null = null;
let last: { command: CommandId; at: number } | null = null;

export function setCommandHandler(next: Handler | null) {
	handler = next;
}

/**
 * Runs a command. On macOS a shortcut can arrive twice, as a key press and
 * as the menu item's event; the second within a moment is dropped.
 */
export function runCommand(command: CommandId) {
	const now = performance.now();
	if (last && last.command === command && now - last.at < 400) return;
	last = { command, at: now };
	handler?.(command);
}

export function isCommandId(value: unknown): value is CommandId {
	return (
		typeof value === "string" &&
		[...SHORTCUTS.map((s) => s.command), "command-menu"].includes(
			value as CommandId,
		)
	);
}
