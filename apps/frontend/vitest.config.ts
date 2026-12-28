import { defineConfig } from "vitest/config";

// Apart from vite.config.ts: the tests need none of its plugins. The message
// functions must exist already (`npm run generate-messages`; turbo does it).
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		environment: "jsdom",
		include: ["src/**/*.test.{ts,tsx}"],
		setupFiles: ["./src/tests/setup.ts"],
		restoreMocks: true,
		// Page tests take a while on slow CI machines (see also setup.ts).
		testTimeout: 30_000,
		// Dates are local: a zone with daylight saving time, on every machine.
		env: { TZ: "Europe/Zurich" },
	},
});
