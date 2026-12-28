import { createFileRoute } from "@tanstack/react-router";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
	DatabaseZap,
	FolderOpen,
	FolderUp,
	History,
	Lock,
	LogOut,
} from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import type { BackupInfo } from "#/api/backups";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { MIN_PASSWORD_LENGTH } from "#/components/unlock-screen";
import {
	useBackupNow,
	useBackupStatus,
	useRestoreBackup,
	useUpdateBackupSettings,
} from "#/hooks/use-backups";
import {
	useChangePassword,
	useCloseDatabase,
	useDatabaseStatus,
	useImportFromPostgres,
	useIsDemo,
	useSetRememberPassword,
} from "#/hooks/use-vault";
import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/database")({
	component: DatabasePage,
});

function errorMessage(error: unknown): string {
	if (error instanceof ApiError && error.kind === "wrongPassword") {
		return m.vault_wrong_password();
	}
	if (error instanceof ApiError && error.kind === "permissionDenied") {
		return m.vault_permission_denied();
	}
	return error instanceof Error ? error.message : String(error);
}

function DatabasePage() {
	const isDemo = useIsDemo();
	if (isDemo) return <DemoCard />;
	return (
		<div className="space-y-6">
			<DatabaseFileCard />
			<BackupCard />
			<ChangePasswordCard />
			<PostgresImportCard />
		</div>
	);
}

/** The demo has no file, so there is nothing to manage here. */
function DemoCard() {
	const close = useCloseDatabase();
	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.demo_database_title()}</CardTitle>
				<CardDescription>{m.demo_database_body()}</CardDescription>
			</CardHeader>
			<CardContent>
				<Button onClick={() => close.mutate()} disabled={close.isPending}>
					<LogOut />
					{m.demo_exit()}
				</Button>
			</CardContent>
		</Card>
	);
}

function DatabaseFileCard() {
	const { data: status } = useDatabaseStatus();
	const close = useCloseDatabase();
	const setRemember = useSetRememberPassword();
	const switchId = useId();
	const passwordId = useId();
	const [askPassword, setAskPassword] = useState(false);
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);

	const toggleRemember = async (remember: boolean) => {
		setError(null);
		if (remember) {
			setAskPassword(true);
			return;
		}
		setAskPassword(false);
		try {
			await setRemember.mutateAsync({ remember: false });
			toast.success(m.settings_password_forgotten());
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const confirmRemember = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		try {
			await setRemember.mutateAsync({ remember: true, password });
			setAskPassword(false);
			setPassword("");
			toast.success(m.settings_password_remembered());
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.settings_file_title()}</CardTitle>
				<CardDescription>{m.settings_file_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="rounded-md border bg-muted/40 px-3 py-2">
					<p className="break-all font-mono text-xs">{status?.path}</p>
				</div>
				<div className="flex items-start gap-3">
					<Switch
						id={switchId}
						checked={askPassword || Boolean(status?.hasSavedPassword)}
						onCheckedChange={toggleRemember}
						disabled={setRemember.isPending}
					/>
					<div className="grid gap-0.5">
						<Label htmlFor={switchId}>{m.vault_remember()}</Label>
						<p className="text-xs text-muted-foreground">
							{m.vault_remember_hint()}
						</p>
					</div>
				</div>
				{askPassword && (
					<form onSubmit={confirmRemember} className="flex items-end gap-2">
						<div className="grid flex-1 gap-2">
							<Label htmlFor={passwordId}>
								{m.settings_current_password()}
							</Label>
							<Input
								id={passwordId}
								type="password"
								autoFocus
								value={password}
								onChange={(event) => setPassword(event.target.value)}
							/>
						</div>
						<Button type="submit" disabled={!password || setRemember.isPending}>
							{m.category_save()}
						</Button>
					</form>
				)}
				{error && <p className="text-sm text-destructive">{error}</p>}
				<Button variant="outline" onClick={() => close.mutate()}>
					<Lock />
					{m.vault_lock()}
				</Button>
			</CardContent>
		</Card>
	);
}

const KEEP_OPTIONS = [5, 10, 20, 50];
const SHOWN_BACKUPS = 8;

const backupDateFormatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

/** `2026-12-17T09:15:30` (local time) → "17 Dec 2026, 09:15". */
function formatBackupDate(value: string): string {
	return backupDateFormatter.format(new Date(value));
}

function formatSize(bytes: number): string {
	return bytes >= 1024 * 1024
		? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
		: `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function BackupCard() {
	const { data: status, isError, error: loadError } = useBackupStatus();
	const backupNow = useBackupNow();
	const updateSettings = useUpdateBackupSettings();
	const restore = useRestoreBackup();
	const switchId = useId();
	const keepId = useId();
	const [restoring, setRestoring] = useState<BackupInfo | null>(null);
	const [error, setError] = useState<string | null>(null);

	const run = async (action: () => Promise<unknown>) => {
		setError(null);
		try {
			await action();
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const chooseFolder = () =>
		run(async () => {
			const folder = await openDialog({
				directory: true,
				defaultPath: status?.folder,
				title: m.backup_choose_folder(),
			});
			if (typeof folder === "string") {
				await updateSettings.mutateAsync({ folder });
				toast.success(m.backup_folder_changed());
			}
		});

	const confirmRestore = () =>
		run(async () => {
			if (!restoring) return;
			await restore.mutateAsync(restoring.path);
			setRestoring(null);
			toast.success(m.backup_restored(), { duration: 10_000 });
		});

	const latest = status?.backups[0];
	// Those from before an update stay available, however old they are.
	const shownBackups = (status?.backups ?? []).filter(
		(backup, index) => index < SHOWN_BACKUPS || backup.appVersion,
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.backup_title()}</CardTitle>
				<CardDescription>{m.backup_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				{isError ? (
					<p className="text-sm text-destructive">{errorMessage(loadError)}</p>
				) : null}
				<div className="flex items-start gap-3">
					<Switch
						id={switchId}
						checked={status?.enabled ?? true}
						onCheckedChange={(enabled) =>
							run(() => updateSettings.mutateAsync({ enabled }))
						}
						disabled={!status || updateSettings.isPending}
						className="mt-0.5"
					/>
					<div className="grid gap-0.5">
						<Label htmlFor={switchId}>{m.backup_auto_label()}</Label>
						<p className="text-xs text-muted-foreground">
							{m.backup_auto_hint()}
						</p>
					</div>
				</div>

				<div className="grid gap-2">
					<span className="text-sm font-medium">{m.backup_folder()}</span>
					<div className="rounded-md border bg-muted/40 px-3 py-2">
						<p className="break-all font-mono text-xs">{status?.folder}</p>
					</div>
					{status?.isDefaultFolder && (
						<p className="text-xs text-muted-foreground">
							{m.backup_default_folder_hint()}
						</p>
					)}
					<div className="flex flex-wrap gap-2">
						<Button
							variant="outline"
							onClick={chooseFolder}
							disabled={!status || updateSettings.isPending}
						>
							<FolderOpen />
							{m.backup_choose_folder()}
						</Button>
						{status && !status.isDefaultFolder && (
							<Button
								variant="ghost"
								onClick={() =>
									run(() => updateSettings.mutateAsync({ folder: null }))
								}
								disabled={updateSettings.isPending}
							>
								{m.backup_use_default_folder()}
							</Button>
						)}
					</div>
				</div>

				<div className="grid max-w-xs gap-2">
					<Label htmlFor={keepId}>{m.backup_keep()}</Label>
					<Select
						value={String(status?.keep ?? 10)}
						onValueChange={(value) =>
							run(() => updateSettings.mutateAsync({ keep: Number(value) }))
						}
						disabled={!status}
					>
						<SelectTrigger id={keepId} className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{[...new Set([...KEEP_OPTIONS, status?.keep ?? 10])]
								.sort((a, b) => a - b)
								.map((keep) => (
									<SelectItem key={keep} value={String(keep)}>
										{m.backup_keep_option({ count: keep })}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
				</div>

				<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
					<Button
						onClick={() =>
							run(async () => {
								await backupNow.mutateAsync();
								toast.success(m.backup_done());
							})
						}
						disabled={!status || backupNow.isPending}
					>
						<FolderUp />
						{backupNow.isPending ? m.backup_running() : m.shortcut_backup()}
					</Button>
					<p className="text-sm text-muted-foreground" aria-live="polite">
						{latest
							? m.backup_last({ date: formatBackupDate(latest.createdAt) })
							: status
								? m.backup_none_yet()
								: null}
					</p>
				</div>

				{error && <p className="text-sm text-destructive">{error}</p>}

				{status && status.backups.length > 0 && (
					<div className="grid gap-2">
						<h3 className="text-sm font-medium">
							{m.backup_list_title({ count: status.backups.length })}
						</h3>
						<ul className="divide-y rounded-md border">
							{shownBackups.map((backup) => (
								<li
									key={backup.path}
									className="flex items-center justify-between gap-4 px-3 py-2 text-sm"
								>
									<span>
										{formatBackupDate(backup.createdAt)}
										<span className="ml-2 text-xs text-muted-foreground">
											{formatSize(backup.size)}
										</span>
										{backup.appVersion && (
											<span className="block text-xs text-muted-foreground">
												{m.backup_before_update({
													version: backup.appVersion,
												})}
											</span>
										)}
									</span>
									<Button
										variant="ghost"
										size="sm"
										onClick={() => setRestoring(backup)}
									>
										<History />
										{m.backup_restore()}
									</Button>
								</li>
							))}
						</ul>
					</div>
				)}
			</CardContent>

			<Dialog
				open={restoring !== null}
				onOpenChange={(open) => {
					if (!open) setRestoring(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{m.backup_restore_title({
								date: restoring ? formatBackupDate(restoring.createdAt) : "",
							})}
						</DialogTitle>
						<DialogDescription>{m.backup_restore_body()}</DialogDescription>
					</DialogHeader>
					{restoring?.appVersion && (
						<p className="text-sm">
							{m.backup_restore_version({ version: restoring.appVersion })}
						</p>
					)}
					{error && <p className="text-sm text-destructive">{error}</p>}
					<DialogFooter>
						<Button variant="outline" onClick={() => setRestoring(null)}>
							{m.category_cancel()}
						</Button>
						<Button onClick={confirmRestore} disabled={restore.isPending}>
							<History />
							{m.backup_restore_confirm()}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Card>
	);
}

function ChangePasswordCard() {
	const changePassword = useChangePassword();
	const currentId = useId();
	const newId = useId();
	const confirmId = useId();
	const [current, setCurrent] = useState("");
	const [next, setNext] = useState("");
	const [confirm, setConfirm] = useState("");
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		if (next.length < MIN_PASSWORD_LENGTH) {
			setError(m.vault_password_too_short({ min: MIN_PASSWORD_LENGTH }));
			return;
		}
		if (next !== confirm) {
			setError(m.vault_password_mismatch());
			return;
		}
		try {
			await changePassword.mutateAsync({
				currentPassword: current,
				newPassword: next,
			});
			setCurrent("");
			setNext("");
			setConfirm("");
			toast.success(m.settings_password_changed());
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.settings_change_password_title()}</CardTitle>
				<CardDescription>
					{m.settings_change_password_subtitle()}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={submit} className="space-y-4">
					<div className="grid gap-2">
						<Label htmlFor={currentId}>{m.settings_current_password()}</Label>
						<Input
							id={currentId}
							type="password"
							autoComplete="current-password"
							value={current}
							onChange={(event) => setCurrent(event.target.value)}
						/>
					</div>
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="grid gap-2">
							<Label htmlFor={newId}>{m.settings_new_password()}</Label>
							<Input
								id={newId}
								type="password"
								autoComplete="new-password"
								value={next}
								onChange={(event) => setNext(event.target.value)}
							/>
						</div>
						<div className="grid gap-2">
							<Label htmlFor={confirmId}>{m.vault_password_confirm()}</Label>
							<Input
								id={confirmId}
								type="password"
								autoComplete="new-password"
								value={confirm}
								onChange={(event) => setConfirm(event.target.value)}
							/>
						</div>
					</div>
					{error && <p className="text-sm text-destructive">{error}</p>}
					<Button
						type="submit"
						disabled={!current || !next || !confirm || changePassword.isPending}
					>
						{m.settings_change_password_submit()}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}

function PostgresImportCard() {
	const importFromPostgres = useImportFromPostgres();
	const ids = {
		host: useId(),
		port: useId(),
		user: useId(),
		password: useId(),
		database: useId(),
	};
	const [config, setConfig] = useState({
		host: "localhost",
		port: "5432",
		user: "postgres",
		password: "",
		database: "budget",
	});
	const [error, setError] = useState<string | null>(null);

	const update =
		(field: keyof typeof config) =>
		(event: React.ChangeEvent<HTMLInputElement>) =>
			setConfig((prev) => ({ ...prev, [field]: event.target.value }));

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		const port = Number(config.port);
		if (!Number.isInteger(port) || port <= 0 || port > 65535) {
			setError(m.settings_pg_invalid_port());
			return;
		}
		try {
			const result = await importFromPostgres.mutateAsync({ ...config, port });
			toast.success(
				m.settings_pg_success({
					categories: result.categories,
					transactions: result.transactions,
				}),
			);
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	const field = (
		key: keyof typeof config,
		label: string,
		type: "text" | "password" = "text",
	) => (
		<div className="grid gap-2">
			<Label htmlFor={ids[key]}>{label}</Label>
			<Input
				id={ids[key]}
				type={type}
				value={config[key]}
				onChange={update(key)}
				autoComplete="off"
			/>
		</div>
	);

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.settings_pg_title()}</CardTitle>
				<CardDescription>{m.settings_pg_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={submit} className="space-y-4">
					<div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
						{field("host", m.settings_pg_host())}
						{field("port", m.settings_pg_port())}
					</div>
					<div className="grid gap-4 sm:grid-cols-3">
						{field("database", m.settings_pg_database())}
						{field("user", m.settings_pg_user())}
						{field("password", m.settings_pg_password(), "password")}
					</div>
					{error && <p className="text-sm text-destructive">{error}</p>}
					<Button type="submit" disabled={importFromPostgres.isPending}>
						<DatabaseZap />
						{importFromPostgres.isPending
							? m.settings_pg_importing()
							: m.settings_pg_submit()}
					</Button>
				</form>
			</CardContent>
		</Card>
	);
}
