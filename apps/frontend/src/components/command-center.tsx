import { useNavigate } from "@tanstack/react-router";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { CommandPalette } from "#/components/command-palette";
import { ShortcutsDialog } from "#/components/shortcuts-dialog";
import { useBackupNow } from "#/hooks/use-backups";
import { useCloseDatabase, useIsDemo } from "#/hooks/use-vault";
import {
	type CommandId,
	isCommandId,
	isOverlayOpen,
	isTyping,
	matchShortcut,
	runCommand,
	setCommandHandler,
} from "#/lib/commands";
import {
	errorMessage,
	PROBLEM_TOAST_ID,
	reportAction,
} from "#/lib/error-toast";
import { currentMonth } from "#/lib/periods";
import { isUnexpected } from "#/lib/problem-report";
import { m } from "#/paraglide/messages";

/**
 * Runs app commands from shortcuts, the macOS menu bar and the command menu,
 * and owns the command menu and the shortcut help. Mounted only while the
 * database is open, so nothing runs on the lock screen.
 */
export function CommandCenter() {
	const navigate = useNavigate();
	const closeDatabase = useCloseDatabase();
	const backupNow = useBackupNow();
	const isDemo = useIsDemo();
	const [paletteOpen, setPaletteOpen] = useState(false);
	const [helpOpen, setHelpOpen] = useState(false);

	const run = useEffectEvent((command: CommandId) => {
		const month = currentMonth();
		switch (command) {
			case "command-menu":
				setHelpOpen(false);
				setPaletteOpen((open) => !open);
				return;
			case "shortcuts":
				setPaletteOpen(false);
				setHelpOpen((open) => !open);
				return;
			case "go-overview":
				navigate({ to: "/analytics/monthly", search: { month } });
				break;
			case "go-transactions":
				navigate({ to: "/transactions", search: { month } });
				break;
			case "go-categories":
				navigate({ to: "/categories" });
				break;
			case "go-insights":
				navigate({ to: "/insights", search: { month } });
				break;
			case "go-subscriptions":
				navigate({ to: "/subscriptions" });
				break;
			case "go-goals":
				navigate({ to: "/goals", search: {} });
				break;
			case "search":
				navigate({ to: "/search", search: {} });
				break;
			case "new-transaction":
				navigate({ to: "/transactions", search: { month, new: true } });
				break;
			case "import":
				navigate({ to: "/import" });
				break;
			case "settings":
				navigate({ to: "/settings/appearance" });
				break;
			case "backup":
				if (isDemo) {
					toast.info(m.demo_unavailable());
					break;
				}
				toast.promise(backupNow.mutateAsync(), {
					loading: m.backup_running(),
					success: m.backup_done(),
					error: (error: unknown) => ({
						message: m.backup_failed({ error: errorMessage(error) }),
						action: isUnexpected(error) ? reportAction(error) : undefined,
					}),
					// Takes the place of the notice for failed changes.
					id: PROBLEM_TOAST_ID,
				});
				break;
			case "lock":
				closeDatabase.mutate();
				break;
		}
		setPaletteOpen(false);
		setHelpOpen(false);
	});

	useEffect(() => {
		setCommandHandler((command) => run(command));
		return () => setCommandHandler(null);
	}, []);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || event.isComposing) return;
			const shortcut = matchShortcut(event);
			if (shortcut) {
				event.preventDefault();
				runCommand(shortcut.command);
				return;
			}
			if (
				event.key === "?" &&
				!event.metaKey &&
				!event.ctrlKey &&
				!isTyping(event.target) &&
				!isOverlayOpen()
			) {
				event.preventDefault();
				runCommand("shortcuts");
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	// The macOS menu bar sends its items' ids (see build_menu in lib.rs).
	useEffect(() => {
		let unlisten: (() => void) | undefined;
		let cancelled = false;
		listen<string>("menu", (event) => {
			if (isCommandId(event.payload)) runCommand(event.payload);
		})
			.then((stop) => {
				if (cancelled) stop();
				else unlisten = stop;
			})
			.catch(() => {
				// Not running inside Tauri (e.g. a browser preview).
			});
		return () => {
			cancelled = true;
			unlisten?.();
		};
	}, []);

	return (
		<>
			<CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
			<ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
		</>
	);
}
