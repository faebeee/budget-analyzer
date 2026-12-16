import { createFileRoute } from "@tanstack/react-router";
import { DatabaseZap, Lock } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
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
import { MIN_PASSWORD_LENGTH } from "#/components/unlock-screen";
import {
	useChangePassword,
	useCloseDatabase,
	useDatabaseStatus,
	useImportFromPostgres,
	useSetRememberPassword,
} from "#/hooks/use-vault";
import { ApiError } from "#/lib/api-client";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

function errorMessage(error: unknown): string {
	if (error instanceof ApiError && error.kind === "wrongPassword") {
		return m.vault_wrong_password();
	}
	if (error instanceof ApiError && error.kind === "permissionDenied") {
		return m.vault_permission_denied();
	}
	return error instanceof Error ? error.message : String(error);
}

function SettingsPage() {
	return (
		<div className="mx-auto max-w-3xl space-y-6 p-8">
			<div>
				<h1 className="text-2xl font-semibold">{m.settings_title()}</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{m.settings_subtitle()}
				</p>
			</div>
			<DatabaseFileCard />
			<ChangePasswordCard />
			<PostgresImportCard />
		</div>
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
