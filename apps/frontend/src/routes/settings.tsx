import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { getVersion } from "@tauri-apps/api/app";
import type { Update } from "@tauri-apps/plugin-updater";
import { Check, Loader2, Monitor, Moon, Sun } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";
import { Page, PageHeader } from "#/components/page";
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
import { useSettings, useUpdateSettings } from "#/hooks/use-settings";
import { toastError } from "#/lib/error-toast";
import { showReport, USER_PROBLEM } from "#/lib/problem-report";
import {
	FORCED_MODE,
	setTheme,
	setThemeMode,
	THEMES,
	type ThemeId,
	type ThemeMode,
	useTheme,
} from "#/lib/theme";
import {
	checkForUpdate,
	installUpdate,
	offerUpdate,
	setAutoCheck,
	useAutoCheck,
} from "#/lib/updates";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings")({ component: SettingsPage });

const MAX_CURRENCY_LENGTH = 10;
const CURRENCY_SUGGESTIONS = ["CHF", "EUR", "USD", "GBP", "€", "$", "£"];

function SettingsPage() {
	const { data: settings } = useSettings();

	return (
		<Page>
			<PageHeader
				title={m.app_settings_title()}
				description={m.app_settings_subtitle()}
			/>
			<div className="space-y-6">
				<AppearanceCard />
				{settings && <CurrencyCard initialCurrency={settings.currency} />}
				<UpdatesCard />
				<ReportCard />
			</div>
		</Page>
	);
}

const MODE_OPTIONS: {
	mode: ThemeMode;
	icon: typeof Sun;
	label: () => string;
}[] = [
	{ mode: "system", icon: Monitor, label: () => m.app_settings_mode_system() },
	{ mode: "light", icon: Sun, label: () => m.app_settings_mode_light() },
	{ mode: "dark", icon: Moon, label: () => m.app_settings_mode_dark() },
];

interface ThemePreview {
	label: () => string;
	description: () => string;
	/** Backdrop of the miniature. */
	backdrop: React.CSSProperties;
	/** The miniature "card". */
	panel: React.CSSProperties;
	/** The miniature "button". */
	button: React.CSSProperties;
	/** Font for the theme's name. */
	font?: string;
}

const MONO = 'ui-monospace, "SF Mono", Menlo, monospace';

/** Hand-drawn miniatures of each theme (light variants; terminal is dark-only). */
const THEME_PREVIEWS: Record<ThemeId, ThemePreview> = {
	default: {
		label: () => m.app_settings_theme_default(),
		description: () => m.app_settings_theme_default_description(),
		backdrop: { background: "oklch(0.955 0.007 150)" },
		panel: {
			background: "white",
			border: "1px solid oklch(0.915 0.008 150)",
			borderRadius: 10,
		},
		button: { background: "oklch(0.5 0.1 170)", borderRadius: 999 },
		font: '"Bricolage Grotesque Variable", sans-serif',
	},
	midnight: {
		label: () => m.app_settings_theme_midnight(),
		description: () => m.app_settings_theme_midnight_description(),
		backdrop: { background: "oklch(0.155 0.01 265)" },
		panel: {
			background: "oklch(0.195 0.01 265)",
			border: "1px solid oklch(0.26 0.01 265)",
			borderRadius: 14,
		},
		button: { background: "oklch(0.92 0.17 122)", borderRadius: 999 },
		font: '"Geist Variable", sans-serif',
	},
	macos: {
		label: () => m.app_settings_theme_macos(),
		description: () => m.app_settings_theme_macos_description(),
		backdrop: {
			background:
				"linear-gradient(90deg, oklch(0.9 0.003 286) 0 22%, oklch(0.968 0.002 286) 22%)",
		},
		panel: {
			background: "white",
			borderRadius: 8,
			boxShadow:
				"0 0 0 0.5px oklch(0 0 0 / 0.12), 0 1px 2px oklch(0 0 0 / 0.06)",
		},
		button: {
			background: "oklch(0.603 0.218 257.4)",
			borderRadius: 4,
			boxShadow: "0 0.5px 1px oklch(0 0 0 / 0.25)",
		},
		font: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
	},
	"dot-matrix": {
		label: () => m.app_settings_theme_dot_matrix(),
		description: () => m.app_settings_theme_dot_matrix_description(),
		backdrop: {
			backgroundColor: "oklch(0.955 0.003 100)",
			backgroundImage:
				"radial-gradient(oklch(0 0 0 / 0.2) 1px, transparent 1.3px)",
			backgroundSize: "7px 7px",
		},
		panel: {
			background: "oklch(0.985 0.002 100)",
			border: "1px dashed oklch(0.6 0 0)",
		},
		button: { background: "oklch(0.58 0.22 27)" },
		font: '"Doto Variable", monospace',
	},
	neumorphism: {
		label: () => m.app_settings_theme_neumorphism(),
		description: () => m.app_settings_theme_neumorphism_description(),
		backdrop: { background: "oklch(0.93 0.012 255)" },
		panel: {
			background: "oklch(0.93 0.012 255)",
			borderRadius: 10,
			boxShadow:
				"4px 4px 8px oklch(0.62 0.035 260 / 0.45), -4px -4px 8px white",
		},
		button: {
			background: "oklch(0.58 0.17 268)",
			borderRadius: 8,
			boxShadow: "2px 2px 4px oklch(0.62 0.035 260 / 0.5)",
		},
	},
	brutalist: {
		label: () => m.app_settings_theme_brutalist(),
		description: () => m.app_settings_theme_brutalist_description(),
		backdrop: { background: "oklch(0.985 0.018 95)" },
		panel: {
			background: "white",
			border: "2px solid black",
			boxShadow: "4px 4px 0 black",
		},
		button: {
			background: "oklch(0.89 0.18 98)",
			border: "2px solid black",
			boxShadow: "2px 2px 0 black",
		},
	},
	glass: {
		label: () => m.app_settings_theme_glass(),
		description: () => m.app_settings_theme_glass_description(),
		backdrop: {
			background:
				"radial-gradient(circle at 15% 20%, oklch(0.78 0.15 300 / 0.8), transparent 60%), radial-gradient(circle at 90% 30%, oklch(0.82 0.12 210 / 0.8), transparent 60%), radial-gradient(circle at 50% 100%, oklch(0.84 0.12 350 / 0.8), transparent 60%), oklch(0.97 0.012 280)",
		},
		panel: {
			background: "oklch(1 0 0 / 0.5)",
			border: "1px solid oklch(1 0 0 / 0.8)",
			borderRadius: 10,
			backdropFilter: "blur(6px)",
		},
		button: { background: "oklch(0.55 0.2 285)", borderRadius: 8 },
	},
	terminal: {
		label: () => m.app_settings_theme_terminal(),
		description: () => m.app_settings_theme_terminal_description(),
		backdrop: {
			background:
				"repeating-linear-gradient(to bottom, oklch(0 0 0 / 0.25) 0 1px, transparent 1px 3px), oklch(0.13 0.012 150)",
		},
		panel: {
			background: "oklch(0.155 0.016 150)",
			border: "1px solid oklch(0.45 0.1 145 / 0.7)",
		},
		button: { background: "oklch(0.86 0.2 145)" },
		font: MONO,
	},
};

function AppearanceCard() {
	const { mode, theme } = useTheme();
	const forcedMode = FORCED_MODE[theme];

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.app_settings_appearance_title()}</CardTitle>
				<CardDescription>
					{m.app_settings_appearance_subtitle()}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<fieldset className="grid gap-2">
					<legend className="mb-3 text-sm font-medium leading-none">
						{m.app_settings_theme()}
					</legend>
					<div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
						{THEMES.map((option) => {
							const preview = THEME_PREVIEWS[option];
							const selected = theme === option;
							return (
								<button
									key={option}
									type="button"
									aria-pressed={selected}
									onClick={() => setTheme(option)}
									className={cn(
										"group overflow-hidden rounded-lg border text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
										selected
											? "border-primary ring-2 ring-primary"
											: "hover:border-foreground/40",
									)}
								>
									<div
										aria-hidden
										className="relative flex h-20 items-center justify-center"
										style={preview.backdrop}
									>
										<div
											className="flex h-12 w-24 flex-col justify-between p-2"
											style={preview.panel}
										>
											<div className="h-1.5 w-12 rounded-full bg-current opacity-30" />
											<div
												className="h-3 w-10 self-end"
												style={preview.button}
											/>
										</div>
										{selected && (
											<span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
												<Check className="size-3" />
											</span>
										)}
									</div>
									<div className="space-y-0.5 border-t bg-card p-2.5">
										<p
											className="text-sm font-semibold"
											style={
												preview.font ? { fontFamily: preview.font } : undefined
											}
										>
											{preview.label()}
										</p>
										<p className="text-xs text-muted-foreground">
											{preview.description()}
										</p>
									</div>
								</button>
							);
						})}
					</div>
				</fieldset>
				<fieldset className="grid gap-2" disabled={Boolean(forcedMode)}>
					<legend className="mb-2 text-sm font-medium leading-none">
						{m.app_settings_mode()}
					</legend>
					<div className="inline-flex w-fit gap-1 rounded-lg border bg-muted/40 p-1">
						{MODE_OPTIONS.map((option) => (
							<Button
								key={option.mode}
								type="button"
								aria-pressed={mode === option.mode}
								size="sm"
								variant={mode === option.mode ? "default" : "ghost"}
								onClick={() => setThemeMode(option.mode)}
							>
								<option.icon />
								{option.label()}
							</Button>
						))}
					</div>
					{forcedMode && (
						<p className="text-xs text-muted-foreground">
							{m.app_settings_mode_forced()}
						</p>
					)}
				</fieldset>
			</CardContent>
		</Card>
	);
}

function CurrencyCard({ initialCurrency }: { initialCurrency: string }) {
	const updateSettings = useUpdateSettings();
	const inputId = useId();
	const listId = useId();
	const [currency, setCurrency] = useState(initialCurrency);
	const trimmed = currency.trim();
	const preview = trimmed ? `${trimmed} 1234.50` : "1234.50";

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		try {
			await updateSettings.mutateAsync({ currency: trimmed });
			toast.success(m.app_settings_saved());
		} catch (error) {
			toastError(error);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.app_settings_currency_title()}</CardTitle>
				<CardDescription>{m.app_settings_currency_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent>
				<form onSubmit={submit} className="space-y-4">
					<div className="grid max-w-xs gap-2">
						<Label htmlFor={inputId}>{m.app_settings_currency_label()}</Label>
						<Input
							id={inputId}
							list={listId}
							value={currency}
							maxLength={MAX_CURRENCY_LENGTH}
							placeholder={m.app_settings_currency_placeholder()}
							autoComplete="off"
							onChange={(event) => setCurrency(event.target.value)}
						/>
						<datalist id={listId}>
							{CURRENCY_SUGGESTIONS.map((suggestion) => (
								<option key={suggestion} value={suggestion} />
							))}
						</datalist>
						<p className="text-xs text-muted-foreground">
							{m.app_settings_currency_preview({ preview })}
						</p>
					</div>
					<div className="flex gap-2">
						<Button
							type="submit"
							disabled={
								updateSettings.isPending || trimmed === initialCurrency.trim()
							}
						>
							{m.category_save()}
						</Button>
						{currency && (
							<Button
								type="button"
								variant="ghost"
								onClick={() => setCurrency("")}
							>
								{m.app_settings_currency_clear()}
							</Button>
						)}
					</div>
				</form>
			</CardContent>
		</Card>
	);
}

type CheckState =
	| { status: "idle" }
	| { status: "checking" }
	| { status: "current" }
	| { status: "available"; update: Update }
	| { status: "failed"; error: string };

function UpdatesCard() {
	const autoCheck = useAutoCheck();
	const switchId = useId();
	const hintId = useId();
	const [state, setState] = useState<CheckState>({ status: "idle" });
	const { data: version } = useQuery({
		queryKey: ["app-version"],
		queryFn: getVersion,
		staleTime: Number.POSITIVE_INFINITY,
	});

	const checkNow = async () => {
		setState({ status: "checking" });
		try {
			const update = await checkForUpdate();
			if (update) {
				setState({ status: "available", update });
				offerUpdate(update);
			} else {
				setState({ status: "current" });
			}
		} catch (error) {
			setState({
				status: "failed",
				error: error instanceof Error ? error.message : String(error),
			});
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.app_settings_updates_title()}</CardTitle>
				<CardDescription>{m.app_settings_updates_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<div className="flex items-start gap-3">
					<Switch
						id={switchId}
						checked={autoCheck}
						onCheckedChange={setAutoCheck}
						aria-describedby={hintId}
						className="mt-0.5"
					/>
					<div className="grid gap-1">
						<Label htmlFor={switchId}>
							{m.app_settings_updates_auto_label()}
						</Label>
						<p id={hintId} className="text-xs text-muted-foreground">
							{m.app_settings_updates_auto_hint()}
						</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
					{state.status === "available" ? (
						<Button onClick={() => void installUpdate(state.update)}>
							{m.app_update_install()}
						</Button>
					) : (
						<Button
							variant="outline"
							onClick={checkNow}
							disabled={state.status === "checking"}
						>
							{state.status === "checking" && (
								<Loader2 className="animate-spin" aria-hidden />
							)}
							{state.status === "checking"
								? m.app_settings_updates_checking()
								: m.app_settings_updates_check()}
						</Button>
					)}
					<p className="text-sm text-muted-foreground" aria-live="polite">
						{state.status === "current" && m.app_settings_updates_current()}
						{state.status === "available" &&
							m.app_settings_updates_available({
								version: state.update.version,
							})}
						{state.status === "failed" &&
							m.app_settings_updates_check_failed({ error: state.error })}
						{(state.status === "idle" || state.status === "checking") &&
							version &&
							m.app_settings_updates_version({ version })}
					</p>
				</div>
			</CardContent>
		</Card>
	);
}

function ReportCard() {
	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.report_title()}</CardTitle>
				<CardDescription>{m.app_settings_report_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent>
				<Button variant="outline" onClick={() => showReport(USER_PROBLEM)}>
					{m.app_settings_report_action()}
				</Button>
			</CardContent>
		</Card>
	);
}
