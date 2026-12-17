import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSyncExternalStore } from "react";

/**
 * Per-device appearance settings (light/dark mode and visual theme). Stored in
 * localStorage rather than the database so the unlock screen is themed too.
 * Applied as a `dark` class and a `data-theme` attribute on <html>; the
 * themes themselves live in `themes.css`.
 */

export const THEME_MODES = ["system", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const THEMES = [
	"default",
	"midnight",
	"macos",
	"dot-matrix",
	"neumorphism",
	"brutalist",
	"glass",
	"terminal",
] as const;
export type ThemeId = (typeof THEMES)[number];

/** Themes that only exist in one color mode. */
export const FORCED_MODE: Partial<Record<ThemeId, "light" | "dark">> = {
	terminal: "dark",
	midnight: "dark",
};

export interface ThemeState {
	mode: ThemeMode;
	theme: ThemeId;
	/** The mode actually shown: forced by the theme, or "system" resolved. */
	resolvedMode: "light" | "dark";
}

const MODE_KEY = "theme-mode";
const THEME_KEY = "theme-style";

const darkQuery =
	typeof window !== "undefined"
		? window.matchMedia("(prefers-color-scheme: dark)")
		: null;

function readStored<T extends string>(
	key: string,
	allowed: readonly T[],
	fallback: T,
): T {
	try {
		const value = localStorage.getItem(key);
		return allowed.includes(value as T) ? (value as T) : fallback;
	} catch {
		return fallback;
	}
}

function resolve(mode: ThemeMode, theme: ThemeId): "light" | "dark" {
	const forced = FORCED_MODE[theme];
	if (forced) return forced;
	if (mode === "system") return darkQuery?.matches ? "dark" : "light";
	return mode;
}

function load(): ThemeState {
	const mode = readStored(MODE_KEY, THEME_MODES, "system");
	const theme = readStored(THEME_KEY, THEMES, "default");
	return { mode, theme, resolvedMode: resolve(mode, theme) };
}

let state: ThemeState = load();
const listeners = new Set<() => void>();

function apply() {
	const root = document.documentElement;
	root.classList.toggle("dark", state.resolvedMode === "dark");
	root.style.colorScheme = state.resolvedMode;
	if (state.theme === "default") {
		delete root.dataset.theme;
	} else {
		root.dataset.theme = state.theme;
	}
	// Keep the native title bar in step; `null` follows the OS.
	const forced = FORCED_MODE[state.theme];
	getCurrentWindow()
		.setTheme(forced ?? (state.mode === "system" ? null : state.mode))
		.catch(() => {
			// Not running inside Tauri (e.g. plain `vite dev` in a browser).
		});
}

function update(next: Partial<Pick<ThemeState, "mode" | "theme">>) {
	const mode = next.mode ?? state.mode;
	const theme = next.theme ?? state.theme;
	state = { mode, theme, resolvedMode: resolve(mode, theme) };
	apply();
	for (const listener of listeners) listener();
}

/** Applies the stored theme. Call once before the first render. */
export function initTheme() {
	apply();
	darkQuery?.addEventListener("change", () => {
		if (state.mode === "system") update({});
	});
}

export function setThemeMode(mode: ThemeMode) {
	localStorage.setItem(MODE_KEY, mode);
	update({ mode });
}

export function setTheme(theme: ThemeId) {
	localStorage.setItem(THEME_KEY, theme);
	update({ theme });
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useTheme(): ThemeState {
	return useSyncExternalStore(subscribe, () => state);
}
