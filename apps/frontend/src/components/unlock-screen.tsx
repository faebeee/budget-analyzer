import { open, save } from "@tauri-apps/plugin-dialog";
import {
	Database,
	FilePlus2,
	FolderOpen,
	KeyRound,
	Sparkles,
	X,
} from "lucide-react";
import {
	type CSSProperties,
	type FormEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import type { RecentFile } from "#/api/vault";
import { BrandMark } from "#/components/brand-mark";
import {
	MigrationDialog,
	type PendingMigration,
} from "#/components/migration-dialog";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Switch } from "#/components/ui/switch";
import {
	useCreateDatabase,
	useForgetRecentFile,
	useOpenDatabase,
	useOpenDemo,
	useRecentFiles,
} from "#/hooks/use-vault";
import { ApiError } from "#/lib/api-client";
import { vaultErrorMessage } from "#/lib/vault-errors";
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

function needsMigration(error: unknown): boolean {
	return error instanceof ApiError && error.kind === "migrationRequired";
}

/** Shown instead of the app until an encrypted database file is unlocked. */
export function UnlockScreen() {
	const { data: recentFiles } = useRecentFiles();
	const openDatabase = useOpenDatabase();
	const openDemo = useOpenDemo();
	const [mode, setMode] = useState<Mode>({ kind: "choose" });
	const [error, setError] = useState<string | null>(null);
	const [migration, setMigration] = useState<PendingMigration | null>(null);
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
			if (needsMigration(err)) {
				setMigration({
					path: file.path,
					name: file.name,
					password: null,
					remember: true,
				});
				return;
			}
			setMode({ kind: "unlock", path: file.path, name: file.name });
			setError(
				err instanceof ApiError && err.kind === "wrongPassword"
					? m.vault_saved_password_outdated()
					: vaultErrorMessage(err),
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

	const startDemo = async () => {
		setError(null);
		try {
			await openDemo.mutateAsync();
		} catch (err) {
			setError(vaultErrorMessage(err));
		}
	};

	const back = () => {
		setError(null);
		setMode({ kind: "choose" });
	};

	return (
		<div className="grid min-h-svh bg-sidebar lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
			<BrandPanel />
			{migration && (
				<MigrationDialog
					migration={migration}
					onCancel={() => setMigration(null)}
				/>
			)}
			<main className="flex items-center justify-center bg-background p-6 sm:p-10 lg:my-3 lg:mr-3 lg:rounded-[1.75rem] lg:shadow-sm">
				<div className="w-full max-w-sm">
					<div className="mb-8 flex items-center gap-3 lg:hidden">
						<BrandMark animated className="size-9" />
						<span className="font-display text-lg font-semibold tracking-[-0.02em]">
							Budget Analyzer
						</span>
					</div>
					<h1 className="font-display text-[2rem] leading-tight font-semibold tracking-[-0.03em]">
						{mode.kind === "create"
							? m.vault_heading_create()
							: m.vault_heading_open()}
					</h1>
					<p className="mt-2 mb-8 text-sm text-muted-foreground">
						{mode.kind === "create"
							? m.vault_create_subtitle()
							: m.vault_unlock_subtitle()}
					</p>
					{mode.kind === "choose" && (
						<ChooseFile
							recentFiles={recentFiles ?? []}
							busy={openDatabase.isPending || openDemo.isPending}
							error={error}
							onSelect={selectRecent}
							onBrowse={browseForFile}
							onCreate={chooseNewFile}
							onDemo={startDemo}
						/>
					)}
					{mode.kind === "unlock" && (
						<UnlockForm
							key={mode.path}
							path={mode.path}
							name={mode.name}
							initialError={error}
							onBack={back}
							onMigrationRequired={setMigration}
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
				</div>
			</main>
		</div>
	);
}

/** Decorative budget bars on the brand side, echoing the monthly view. */
const BRAND_BARS = [
	{ width: 74, color: "var(--primary)" },
	{ width: 48, color: "var(--primary)" },
	{ width: 91, color: "var(--caution)" },
	{ width: 33, color: "var(--primary)" },
];

function BrandPanel() {
	return (
		<aside className="hidden flex-col justify-between p-12 lg:flex">
			<div className="flex items-center gap-3">
				<BrandMark animated className="size-10" />
				<span className="font-display text-xl font-semibold tracking-[-0.02em]">
					Budget Analyzer
				</span>
			</div>
			<div>
				<p
					className="settle-in max-w-[13ch] font-display text-[3.5rem] leading-[1] font-semibold tracking-[-0.045em]"
					style={{ "--i": 0 } as CSSProperties}
				>
					{m.vault_headline()}
				</p>
				<p
					className="settle-in mt-5 max-w-[40ch] text-[0.9375rem] leading-relaxed text-muted-foreground"
					style={{ "--i": 1 } as CSSProperties}
				>
					{m.vault_tagline()}
				</p>
			</div>
			<div aria-hidden="true" className="grid max-w-md gap-3.5">
				{BRAND_BARS.map((bar, index) => (
					<span key={bar.width} className="block h-2.5 rounded-full bg-track">
						<span
							className="bar-grow block h-full rounded-full"
							style={
								{
									width: `${bar.width}%`,
									background: bar.color,
									"--i": index + 6,
								} as CSSProperties
							}
						/>
					</span>
				))}
			</div>
		</aside>
	);
}

function ChooseFile({
	recentFiles,
	busy,
	error,
	onSelect,
	onBrowse,
	onCreate,
	onDemo,
}: {
	recentFiles: RecentFile[];
	busy: boolean;
	error: string | null;
	onSelect: (file: RecentFile) => void;
	onBrowse: () => void;
	onCreate: () => void;
	onDemo: () => void;
}) {
	const forget = useForgetRecentFile();
	const demoHintId = useId();

	return (
		<div className="space-y-4">
			{recentFiles.length > 0 && (
				<div className="space-y-2">
					<p className="text-sm font-medium text-muted-foreground">
						{m.vault_recent_files()}
					</p>
					<ul className="divide-y overflow-hidden rounded-2xl border bg-card">
						{recentFiles.map((file) => (
							<li key={file.path} className="flex items-center gap-2 pr-2">
								<button
									type="button"
									disabled={!file.exists || busy}
									onClick={() => onSelect(file)}
									className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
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
				<Button variant="outline" size="lg" onClick={onBrowse} disabled={busy}>
					<FolderOpen />
					{m.vault_open_file()}
				</Button>
				<Button size="lg" onClick={onCreate} disabled={busy}>
					<FilePlus2 />
					{m.vault_create_file()}
				</Button>
			</div>
			<div className="grid gap-1 border-t pt-4">
				<Button
					variant="ghost"
					size="lg"
					onClick={onDemo}
					disabled={busy}
					aria-describedby={demoHintId}
				>
					<Sparkles />
					{m.demo_start()}
				</Button>
				<p
					id={demoHintId}
					className="text-center text-xs text-muted-foreground"
				>
					{m.demo_start_hint()}
				</p>
			</div>
		</div>
	);
}

function FileBadge({ name, path }: { name: string; path: string }) {
	return (
		<div className="flex items-center gap-3 rounded-2xl border bg-muted/50 px-4 py-3">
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
	onMigrationRequired,
}: {
	path: string;
	name: string;
	initialError: string | null;
	onBack: () => void;
	onMigrationRequired: (migration: PendingMigration) => void;
}) {
	const openDatabase = useOpenDatabase();
	const passwordId = useId();
	const [password, setPassword] = useState("");
	const [remember, setRemember] = useState(false);
	const [error, setError] = useState(initialError);
	const fieldRef = useRef<HTMLDivElement>(null);

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		try {
			await openDatabase.mutateAsync({ path, password, remember });
		} catch (err) {
			if (needsMigration(err)) {
				onMigrationRequired({ path, name, password, remember });
				return;
			}
			setError(vaultErrorMessage(err));
			// Restart the refusal nudge, even on repeated failures.
			const field = fieldRef.current;
			if (field) {
				field.classList.remove("shake");
				void field.offsetWidth;
				field.classList.add("shake");
			}
		}
	};

	return (
		<form onSubmit={submit} className="space-y-4">
			<FileBadge name={name} path={path} />
			<div ref={fieldRef} className="grid gap-2">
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
				<Button
					type="submit"
					className="min-w-28"
					disabled={!password || openDatabase.isPending}
				>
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
			setError(vaultErrorMessage(err));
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
