import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PresetDialog } from "#/components/preset-dialog";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { toastError } from "#/lib/error-toast";
import {
	EMPTY_MAPPING,
	type ImportPreset,
	loadSavedPresets,
	type Mapping,
	renameImportChoice,
	savedPresetId,
	storeSavedPresets,
	usedColumns,
	withPreset,
} from "#/lib/import-presets";
import { m } from "#/paraglide/messages";

/** The settings section to add, change and delete import presets. */
export function ImportPresetsCard() {
	const [presets, setPresets] = useState(loadSavedPresets);
	/** The preset in the dialog; "new" for one that isn't saved yet. */
	const [edited, setEdited] = useState<ImportPreset | "new" | null>(null);
	const previous = edited === "new" ? null : edited;

	const store = (next: ImportPreset[]) => {
		try {
			storeSavedPresets(next);
		} catch (error) {
			toastError(error);
			return false;
		}
		setPresets(next);
		return true;
	};

	const save = (name: string, mapping: Mapping) => {
		const others = presets.filter((preset) => preset.id !== previous?.id);
		if (!store(withPreset(others, name, mapping))) return;
		if (previous) renameImportChoice(previous.id, savedPresetId(name));
		setEdited(null);
		toast.success(m.import_preset_saved({ name }));
	};

	const remove = (deleted: ImportPreset) => {
		if (!store(presets.filter((preset) => preset.id !== deleted.id))) return;
		toast.success(m.import_preset_deleted({ name: deleted.name }), {
			action: {
				label: m.import_preset_undo(),
				onClick: () => {
					// From the storage: the others may have changed since.
					const { name, mapping } = deleted;
					store(withPreset(loadSavedPresets(), name, mapping));
				},
			},
		});
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>{m.import_presets_title()}</CardTitle>
				<CardDescription>{m.import_presets_subtitle()}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				{presets.length > 0 ? (
					<ul className="divide-y rounded-xl border">
						{presets.map((preset) => (
							<li
								key={preset.id}
								className="flex items-center gap-2 py-2 pr-2 pl-4"
							>
								<div className="min-w-0 flex-1">
									<p className="font-medium [overflow-wrap:anywhere]">
										{preset.name}
									</p>
									<p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
										{usedColumns(preset.mapping).join(" · ")}
									</p>
								</div>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={m.import_presets_edit({ name: preset.name })}
									title={m.import_presets_edit({ name: preset.name })}
									onClick={() => setEdited(preset)}
								>
									<Pencil />
								</Button>
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={m.import_presets_delete({ name: preset.name })}
									title={m.import_presets_delete({ name: preset.name })}
									onClick={() => remove(preset)}
								>
									<Trash2 />
								</Button>
							</li>
						))}
					</ul>
				) : (
					<p className="text-sm text-muted-foreground">
						{m.import_presets_empty()}
					</p>
				)}
				<Button variant="outline" onClick={() => setEdited("new")}>
					<Plus />
					{m.import_presets_add()}
				</Button>
			</CardContent>
			{edited && (
				<PresetDialog
					title={
						previous ? m.import_preset_edit() : m.import_presets_add_title()
					}
					description={m.import_presets_dialog_body()}
					initialName={previous?.name ?? ""}
					initialMapping={previous?.mapping ?? EMPTY_MAPPING}
					savedPresets={presets.filter((preset) => preset !== previous)}
					onSave={(name, mapping) => mapping && save(name, mapping)}
					onCancel={() => setEdited(null)}
				/>
			)}
		</Card>
	);
}
