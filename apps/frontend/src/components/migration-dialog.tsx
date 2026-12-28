import { useState } from "react";
import { toast } from "sonner";
import type { MigrationChoice } from "#/api/vault";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { useBackupFolder, useOpenDatabase } from "#/hooks/use-vault";
import { vaultErrorMessage } from "#/lib/vault-errors";
import { m } from "#/paraglide/messages";

/** A file that needs an update, and how the user was unlocking it. */
export interface PendingMigration {
	path: string;
	name: string;
	password: string | null;
	remember: boolean;
}

/**
 * Asks before a database file from an older version of the app is updated.
 * Until the user confirms, the file is not touched. A copy is made first, to
 * be able to go back to the older version.
 */
export function MigrationDialog({
	migration,
	onCancel,
}: {
	migration: PendingMigration;
	onCancel: () => void;
}) {
	const openDatabase = useOpenDatabase();
	const { data: folder } = useBackupFolder(migration.path);
	const [error, setError] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);
	const busy = openDatabase.isPending;

	const update = async (migrate: MigrationChoice) => {
		setError(null);
		try {
			const { backup } = await openDatabase.mutateAsync({
				path: migration.path,
				password: migration.password,
				remember: migration.remember,
				migrate,
			});
			toast.success(m.migration_done(), {
				description: backup
					? m.migration_done_backup({ name: backup.name })
					: undefined,
				// Long enough to read the file name.
				duration: 20_000,
			});
		} catch (err) {
			setError(vaultErrorMessage(err));
			setFailed(true);
		}
	};

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onCancel();
			}}
		>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>{m.migration_title()}</DialogTitle>
					<DialogDescription>
						{m.migration_body({ name: migration.name })}
					</DialogDescription>
				</DialogHeader>
				<div className="grid gap-3 text-sm">
					<p>{m.migration_warning()}</p>
					<p>{m.migration_backup_info()}</p>
					{folder && (
						<div className="rounded-xl border bg-muted/50 px-4 py-3">
							<p className="font-medium">{m.migration_backup_folder()}</p>
							<p className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
								{folder}
							</p>
						</div>
					)}
					{error && (
						<p role="alert" className="text-destructive">
							{m.migration_failed({ error })}
						</p>
					)}
				</div>
				<DialogFooter>
					<Button
						type="button"
						variant="ghost"
						onClick={onCancel}
						disabled={busy}
					>
						{m.category_cancel()}
					</Button>
					{failed && (
						<Button
							type="button"
							variant="outline"
							onClick={() => update("skipBackup")}
							disabled={busy}
						>
							{m.migration_without_backup()}
						</Button>
					)}
					<Button
						type="button"
						onClick={() => update("backup")}
						disabled={busy}
					>
						{m.migration_with_backup()}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
