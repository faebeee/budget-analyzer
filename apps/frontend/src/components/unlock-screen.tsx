import { open, save } from "@tauri-apps/plugin-dialog";
import {
	Database,
	FilePlus2,
	FolderOpen,
	KeyRound,
	Lock,
	X,
} from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import type { RecentFile } from "#/api/vault";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Switch } from "#/components/ui/switch";
import {
	useCreateDatabase,
	useForgetRecentFile,
	useOpenDatabase,
	useRecentFiles,
} from "#/hooks/use-vault";
import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

const FILE_FILTERS = [
	{ name: "Budget Analyzer database", extensions: ["sqlite", "db"] },
];

export const MIN_PASSWORD_LENGTH = 8;

type Mode =
	| { kind: "choose" }
	| { kind: "unlock"; path: string; name: string }
	| { kind: "create"; path: string; name: string };

function fileName(path: string): string {
	return path.split(/[\\/]/).pop() ?? path;
}

function errorMessage(error: unknown): string {
	if (error instanceof ApiError && error.kind === "wrongPassword") {
		return m.vault_wrong_password();
	}
	if (error instanceof ApiError && error.kind === "permissionDenied") {
		return m.vault_permission_denied();
	}
	return error instanceof Error ? error.message : String(error);
}

/** Shown instead of the app until an encrypted database file is unlocked. */
export function UnlockScreen() {
	const { data: recentFiles } = useRecentFiles();
	const openDatabase = useOpenDatabase();
	const [mode, setMode] = useState<Mode>({ kind: "choose" });
	const [error, setError] = useState<string | null>(null);
	const autoUnlockTried = useRef(false);

	const unlockWithKeychain = async (file: RecentFile) => {
		setError(null);
		try {
			await openDatabase.mutateAsync({
				path: file.path,
				password: null,
				remember: true,
			});
		} catch (err) {
			setMode({ kind: "unlock", path: file.path, name: file.name });
			setError(
				err instanceof ApiError && err.kind === "wrongPassword"
					? m.vault_saved_password_outdated()
					: errorMessage(err),
			);
		}
	};

	// Unlock the most recently used file automatically if its password is
	// remembered on this device.
	useEffect(() => {
		if (!recentFiles || autoUnlockTried.current) return;
		autoUnlockTried.current = true;
		const [latest] = recentFiles;
		if (latest?.exists && latest.hasSavedPassword) {
			void unlockWithKeychain(latest);
		}
	});

	const selectRecent = (file: RecentFile) => {
		if (!file.exists) return;
		if (file.hasSavedPassword) {
			void unlockWithKeychain(file);
		} else {
			setError(null);
			setMode({ kind: "unlock", path: file.path, name: file.name });
		}
	};

	const browseForFile = async () => {
		const path = await open({ multiple: false, filters: FILE_FILTERS });
		if (typeof path === "string") {
			setError(null);
			setMode({ kind: "unlock", path, name: fileName(path) });
		}
	};

	const chooseNewFile = async () => {
		const path = await save({
			defaultPath: "budget.sqlite",
			filters: FILE_FILTERS,
		});
		if (path) {
			setError(null);
			setMode({ kind: "create", path, name: fileName(path) });
		}
	};

	const back = () => {
		setError(null);
		setMode({ kind: "choose" });
	};

	return (
		<div className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
			<Card className="w-full max-w-md">
				<CardHeader className="text-center">
					<div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
						<Lock className="size-6" />
					</div>
					<CardTitle className="text-xl">Budget Analyzer</CardTitle>
					<CardDescription>
						{mode.kind === "create"
							? m.vault_create_subtitle()
							: m.vault_unlock_subtitle()}
					</CardDescription>
				</CardHeader>
				<CardContent>
					{mode.kind === "choose" && (
						<ChooseFile
							recentFiles={recentFiles ?? []}
							busy={openDatabase.isPending}
							error={error}
							onSelect={selectRecent}
							onBrowse={browseForFile}
							onCreate={chooseNewFile}
						/>
					)}
					{mode.kind === "unlock" && (
						<UnlockForm
							key={mode.path}
							path={mode.path}
							name={mode.name}
							initialError={error}
							onBack={back}
						/>
					)}
					{mode.kind === "create" && (
						<CreateForm
							key={mode.path}
							path={mode.path}
							name={mode.name}
							onBack={back}
						/>
					)}
				</CardContent>
			</Card>
		</div>
	);
}

function ChooseFile({
	recentFiles,
	busy,
	error,
	onSelect,
	onBrowse,
	onCreate,
}: {
	recentFiles: RecentFile[];
	busy: boolean;
	error: string | null;
	onSelect: (file: RecentFile) => void;
	onBrowse: () => void;
	onCreate: () => void;
}) {
	const forget = useForgetRecentFile();

	return (
		<div className="space-y-4">
			{recentFiles.length > 0 && (
				<div className="space-y-2">
					<p className="text-sm font-medium">{m.vault_recent_files()}</p>
					<ul className="divide-y rounded-md border">
						{recentFiles.map((file) => (
							<li key={file.path} className="flex items-center gap-2 pr-2">
								<button
									type="button"
									disabled={!file.exists || busy}
									onClick={() => onSelect(file)}
									className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
									title={file.path}
								>
									<Database className="size-4 shrink-0 text-muted-foreground" />
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-medium">
											{file.name}
										</span>
										<span className="block truncate text-xs text-muted-foreground">
											{file.exists ? file.path : m.vault_file_missing()}
										</span>
									</span>
									{file.hasSavedPassword && (
										<KeyRound
											className="size-4 shrink-0 text-muted-foreground"
											aria-label={m.vault_password_saved()}
										/>
									)}
								</button>
								<Button
									variant="ghost"
									size="icon"
									className="size-7"
									aria-label={m.vault_forget_file()}
									title={m.vault_forget_file()}
									onClick={() => forget.mutate(file.path)}
								>
									<X />
								</Button>
							</li>
						))}
					</ul>
				</div>
			)}
			{error && <p className="text-sm text-destructive">{error}</p>}
			<div className="grid gap-2">
				<Button variant="outline" onClick={onBrowse} disabled={busy}>
					<FolderOpen />
					{m.vault_open_file()}
				</Button>
				<Button onClick={onCreate} disabled={busy}>
					<FilePlus2 />
					{m.vault_create_file()}
				</Button>
			</div>
		</div>
	);
}

function FileBadge({ name, path }: { name: string; path: string }) {
	return (
		<div className="flex items-center gap-3 rounded-md border bg-muted/40 px-3 py-2">
			<Database className="size-4 shrink-0 text-muted-foreground" />
			<div className="min-w-0">
				<p className="truncate text-sm font-medium">{name}</p>
				<p className="truncate text-xs text-muted-foreground" title={path}>
					{path}
				</p>
			</div>
		</div>
	);
}

function RememberSwitch({
	checked,
	onChange,
}: {
	checked: boolean;
	onChange: (value: boolean) => void;
}) {
	const id = useId();
	return (
		<div className="flex items-start gap-3">
			<Switch id={id} checked={checked} onCheckedChange={onChange} />
			<div className="grid gap-0.5">
				<Label htmlFor={id}>{m.vault_remember()}</Label>
				<p className="text-xs text-muted-foreground">
					{m.vault_remember_hint()}
				</p>
			</div>
		</div>
	);
}

function UnlockForm({
	path,
	name,
	initialError,
	onBack,
}: {
	path: string;
	name: string;
	initialError: string | null;
	onBack: () => void;
}) {
	const openDatabase = useOpenDatabase();
	const passwordId = useId();
	const [password, setPassword] = useState("");
	const [remember, setRemember] = useState(false);
	const [error, setError] = useState(initialError);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		try {
			await openDatabase.mutateAsync({ path, password, remember });
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	return (
		<form onSubmit={submit} className="space-y-4">
			<FileBadge name={name} path={path} />
			<div className="grid gap-2">
				<Label htmlFor={passwordId}>{m.vault_password()}</Label>
				<Input
					id={passwordId}
					type="password"
					autoFocus
					autoComplete="current-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
					aria-invalid={Boolean(error)}
				/>
				{error && <p className="text-sm text-destructive">{error}</p>}
			</div>
			<RememberSwitch checked={remember} onChange={setRemember} />
			<div className="flex justify-between gap-2">
				<Button type="button" variant="ghost" onClick={onBack}>
					{m.vault_back()}
				</Button>
				<Button type="submit" disabled={!password || openDatabase.isPending}>
					{m.vault_unlock()}
				</Button>
			</div>
		</form>
	);
}

function CreateForm({
	path,
	name,
	onBack,
}: {
	path: string;
	name: string;
	onBack: () => void;
}) {
	const createDatabase = useCreateDatabase();
	const passwordId = useId();
	const confirmId = useId();
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [remember, setRemember] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		if (password.length < MIN_PASSWORD_LENGTH) {
			setError(m.vault_password_too_short({ min: MIN_PASSWORD_LENGTH }));
			return;
		}
		if (password !== confirm) {
			setError(m.vault_password_mismatch());
			return;
		}
		try {
			await createDatabase.mutateAsync({ path, password, remember });
		} catch (err) {
			setError(errorMessage(err));
		}
	};

	return (
		<form onSubmit={submit} className="space-y-4">
			<FileBadge name={name} path={path} />
			<div className="grid gap-2">
				<Label htmlFor={passwordId}>{m.vault_password()}</Label>
				<Input
					id={passwordId}
					type="password"
					autoFocus
					autoComplete="new-password"
					value={password}
					onChange={(event) => setPassword(event.target.value)}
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
			<p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
				{m.vault_password_warning()}
			</p>
			{error && <p className="text-sm text-destructive">{error}</p>}
			<RememberSwitch checked={remember} onChange={setRemember} />
			<div className="flex justify-between gap-2">
				<Button type="button" variant="ghost" onClick={onBack}>
					{m.vault_back()}
				</Button>
				<Button
					type="submit"
					disabled={!password || !confirm || createDatabase.isPending}
				>
					{m.vault_create()}
				</Button>
			</div>
		</form>
	);
}
