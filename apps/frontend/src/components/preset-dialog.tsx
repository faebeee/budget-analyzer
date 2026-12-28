import { type FormEvent, useId, useState } from "react";
import { ImportMappingFields } from "#/components/import-mapping-fields";
import { Button } from "#/components/ui/button";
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
	buildConfig,
	hasAllColumns,
	type ImportPreset,
	MAX_PRESET_NAME_LENGTH,
	type Mapping,
	savedPresetId,
} from "#/lib/import-presets";
import { m } from "#/paraglide/messages";

/** What is wrong with a mapping, or null. */
export function mappingError(mapping: Mapping): string | null {
	if (!buildConfig(mapping)) return m.import_header_row_invalid();
	return hasAllColumns(mapping) ? null : m.import_columns_required();
}

/** Asks for the name of a preset and, with `initialMapping`, its settings. */
export function PresetDialog({
	title,
	description,
	initialName,
	initialMapping,
	savedPresets,
	onSave,
	onCancel,
}: {
	title: string;
	description: string;
	initialName: string;
	initialMapping?: Mapping;
	/** Those that saving under their name would replace. */
	savedPresets: readonly ImportPreset[];
	onSave: (name: string, mapping: Mapping | undefined) => void;
	onCancel: () => void;
}) {
	const nameId = useId();
	const hintId = useId();
	const [name, setName] = useState(initialName);
	const [mapping, setMapping] = useState(initialMapping);
	const [error, setError] = useState<string | null>(null);
	const trimmed = name.trim();
	const reserved =
		trimmed.toLowerCase() === m.import_preset_custom().toLowerCase();
	const replaced = savedPresets.find(
		(preset) => preset.id === savedPresetId(trimmed),
	);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (!trimmed || reserved) return;
		const invalid = mapping ? mappingError(mapping) : null;
		setError(invalid);
		if (!invalid) onSave(trimmed, mapping);
	};

	return (
		<Dialog open onOpenChange={(open) => !open && onCancel()}>
			<DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto">
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						<DialogDescription>{description}</DialogDescription>
					</DialogHeader>
					<div className="grid gap-2">
						<Label htmlFor={nameId}>{m.import_preset_name()}</Label>
						<Input
							id={nameId}
							value={name}
							maxLength={MAX_PRESET_NAME_LENGTH}
							placeholder={m.import_preset_name_placeholder()}
							autoComplete="off"
							aria-invalid={reserved}
							aria-describedby={hintId}
							onChange={(event) => setName(event.target.value)}
						/>
						<p
							id={hintId}
							aria-live="polite"
							className="min-h-4 text-xs text-muted-foreground"
						>
							{reserved && m.import_preset_name_reserved()}
							{replaced && m.import_preset_replaces({ name: replaced.name })}
						</p>
					</div>
					{mapping && (
						<ImportMappingFields
							mapping={mapping}
							onChange={(fields) => setMapping({ ...mapping, ...fields })}
						/>
					)}
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button type="button" variant="ghost" onClick={onCancel}>
							{m.category_cancel()}
						</Button>
						<Button type="submit" disabled={!trimmed || reserved}>
							{replaced ? m.import_preset_replace() : m.category_save()}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
