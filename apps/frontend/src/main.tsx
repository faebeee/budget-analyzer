import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initTheme } from "#/lib/theme";
import { getLocale } from "#/paraglide/runtime";
import { getRouter } from "./router";
import "./styles.css";

const router = getRouter();
document.documentElement.lang = getLocale();
initTheme();

const rootElement = document.getElementById("app");
if (!rootElement) {
	throw new Error("Missing #app root element");
}

createRoot(rootElement).render(
	<StrictMode>
		<QueryClientProvider client={router.options.context.queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>
	</StrictMode>,
);
