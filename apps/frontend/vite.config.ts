import { paraglideVitePlugin } from "@inlang/paraglide-js";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Static SPA served by Tauri: `tauri dev` loads the dev server below,
// `tauri build` bundles `dist/`.
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
	resolve: { tsconfigPaths: true },
	clearScreen: false,
	server: {
		port: 1420,
		strictPort: true,
		host: host || false,
		watch: { ignored: ["**/src-tauri/**"] },
	},
	envPrefix: ["VITE_", "TAURI_ENV_*"],
	build: {
		target:
			process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari15",
		sourcemap: !!process.env.TAURI_ENV_DEBUG,
	},
	plugins: [
		devtools(),
		paraglideVitePlugin({
			project: "./project.inlang",
			outdir: "./src/paraglide",
			// No locale in the URL in a desktop app: remember the choice locally.
			strategy: ["localStorage", "preferredLanguage", "baseLocale"],
		}),
		tanstackRouter({ target: "react", autoCodeSplitting: true }),
		tailwindcss(),
		viteReact(),
		babel({ presets: [reactCompilerPreset()] }),
	],
});
