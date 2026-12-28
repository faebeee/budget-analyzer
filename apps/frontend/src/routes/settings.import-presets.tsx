import { createFileRoute } from "@tanstack/react-router";
import { ImportPresetsCard } from "#/components/import-presets-card";

export const Route = createFileRoute("/settings/import-presets")({
	component: ImportPresetsCard,
});
