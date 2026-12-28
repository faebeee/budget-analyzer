import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import {
	AlertTriangle,
	Database,
	FileUp,
	Pencil,
	Save,
	Settings2,
	Tag,
	Undo2,
	Upload,
	X,
} from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { ParsedTransaction, SkippedRow } from "#/api/import";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
import { ImportMappingFields } from "#/components/import-mapping-fields";
import { Page, PageHeader } from "#/components/page";
import { mappingError, PresetDialog } from "#/components/preset-dialog";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import {
	useImportColumns,
	useImportDetection,
	useImportPersist,
	useImportPreview,
} from "#/hooks/use-import";
import { toastError } from "#/lib/error-toast";
import { formatCurrency } from "#/lib/format";
import {
	buildConfig,
	CUSTOM_PRESET,
	hasAllColumns,
	type ImportPreset,
	loadImportChoice,
	loadSavedPresets,
	type Mapping,
	mappingFromConfig,
	savedPresetId,
	saveImportChoice,
	storeSavedPresets,
	usedColumns,
	withPreset,
} from "#/lib/import-presets";
import {
	isCsvFile,
	subscribePendingImport,
	takePendingImport,
} from "#/lib/pending-import";
import { currentMonth } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/import")({
	component: ImportPage,
});

/** Date, description and amount. */
const MIN_COLUMNS = 3;

/** What a file is read with: a saved preset or custom settings. */
interface Choice {
	preset: string;
	mapping: Mapping;
}

/** A previewed transaction and its position in the parsed file. */
type PreviewRow = ParsedTransaction & { index: number };

const previewColumns: DataTableColumnDef<PreviewRow, unknown>[] = [
	{
		id: "status",
		accessorKey: "duplicate",
		header: () => (
			<DataTableHead style={{ width: 150 }}>
				<span className="sr-only">{m.import_status()}</span>
			</DataTableHead>
		),
		size: 150,
		minSize: 120,
		maxSize: 200,
		cell: (info) => (
			<DataTableCell style={{ width: info.column.getSize() }}>
				{info.getValue() ? (
					<span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
						{m.import_already_imported()}
					</span>
				) : (
					<span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">
						{m.import_new()}
					</span>
				)}
			</DataTableCell>
		),
	},
	{
		accessorKey: "date",
		header: () => (
			<DataTableHead style={{ width: 120 }}>
				{m.transaction_date()}
			</DataTableHead>
		),
		size: 120,
		minSize: 100,
		maxSize: 180,
		cell: (info) => (
			<DataTableCell style={{ width: info.column.getSize() }}>
				{info.getValue() as string}
			</DataTableCell>
		),
	},
	{
		accessorKey: "description",
		header: () => (
			// Without a width, it takes the space the others leave.
			<DataTableHead>{m.transaction_description()}</DataTableHead>
		),
		cell: (info) => (
			<DataTableCell
				className={cn(
					"font-medium",
					info.row.original.duplicate && "text-muted-foreground",
				)}
			>
				{info.getValue() as string}
				{info.row.original.categoryName && (
					<span className="mt-0.5 flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
						<Tag className="size-3 shrink-0" aria-hidden="true" />
						<span className="sr-only">{m.transaction_category()}</span>
						{info.row.original.categoryName}
					</span>
				)}
			</DataTableCell>
		),
	},
	{
		accessorKey: "amount",
		header: () => (
			<DataTableHead className="text-right" style={{ width: 140 }}>
				{m.transaction_amount()}
			</DataTableHead>
		),
		size: 140,
		minSize: 100,
		maxSize: 200,
		cell: (info) => (
			<DataTableCell
				className="text-right whitespace-nowrap"
				style={{ width: info.column.getSize() }}
			>
				{formatCurrency(info.getValue() as number)}
			</DataTableCell>
		),
	},
];

const skippedColumns: DataTableColumnDef<SkippedRow, unknown>[] = [
	{
		accessorKey: "line",
		header: () => (
			<DataTableHead style={{ width: 80 }}>
				{m.import_skipped_line()}
			</DataTableHead>
		),
		size: 80,
		minSize: 60,
		maxSize: 120,
		cell: (info) => (
			<DataTableCell style={{ width: info.column.getSize() }}>
				{info.getValue() as number}
			</DataTableCell>
		),
	},
	{
		accessorKey: "reason",
		header: () => (
			<DataTableHead style={{ width: 200 }}>
				{m.import_skipped_reason()}
			</DataTableHead>
		),
		size: 200,
		minSize: 120,
		maxSize: 320,
		cell: (info) => (
			<DataTableCell style={{ width: info.column.getSize() }}>
				{info.getValue() as string}
			</DataTableCell>
		),
	},
	{
		accessorKey: "raw",
		header: () => (
			<DataTableHead style={{ width: 340 }}>
				{m.import_skipped_raw()}
			</DataTableHead>
		),
		size: 340,
		minSize: 160,
		cell: (info) => (
			<DataTableCell
				className="text-xs text-muted-foreground"
				style={{ width: info.column.getSize() }}
			>
				{JSON.stringify(info.getValue())}
			</DataTableCell>
		),
	},
];

function ImportPage() {
	const detect = useImportDetection();
	const preview = useImportPreview();
	const persist = useImportPersist();
	const navigate = useNavigate();

	const [{ preset: initialPreset, mapping: initial }] =
		useState(loadImportChoice);
	const [preset, setPreset] = useState(initialPreset);
	const [file, setFile] = useState<File | null>(null);
	const [mapping, setMapping] = useState(initial);
	const [savedPresets, setSavedPresets] = useState(loadSavedPresets);
	/** The saved preset whose settings are being edited, by name. */
	const [editedName, setEditedName] = useState("");
	const [saveOpen, setSaveOpen] = useState(false);
	const [formError, setFormError] = useState<string | null>(null);
	/** What was found out about the chosen file. */
	const [detected, setDetected] = useState<string | null>(null);
	/** The last chosen file, in case another one is still being looked at. */
	const latestFile = useRef<File | null>(null);
	const [dragging, setDragging] = useState(false);
	/** Positions of the previewed transactions the user removed. */
	const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
	const change = (fields: Partial<Mapping>) =>
		setMapping((current) => ({ ...current, ...fields }));
	const savedPreset = savedPresets.find((item) => item.id === preset);
	const isCustom = preset === CUSTOM_PRESET;
	const usedMapping = savedPreset?.mapping ?? mapping;

	const choosePreset = (value: string) => {
		setPreset(value);
		setEditedName("");
		setFormError(null);
		setDetected(null);
		// The preview was made with the other mapping.
		preview.reset();
	};

	const columnQuery = useImportColumns(
		isCustom ? file : null,
		mapping.delimiter,
		buildConfig(mapping)?.headerRowIndex,
	);
	// Without a file, the previous file's columns would still be there.
	const columnNames = (isCustom && file && columnQuery.data) || [];
	const openSave = () => {
		const error = mappingError(mapping);
		setFormError(error);
		setSaveOpen(error === null);
	};

	const savePreset = (name: string) => {
		const id = savedPresetId(name);
		const presets = withPreset(savedPresets, name, mapping);
		try {
			storeSavedPresets(presets);
		} catch (error) {
			toastError(error);
			return;
		}
		saveImportChoice(id, mapping);
		setSavedPresets(presets);
		// Not choosePreset: the preview was made with these settings.
		setPreset(id);
		setSaveOpen(false);
		setEditedName("");
		toast.success(m.import_preset_saved({ name }));
	};

	const editPreset = (edited: ImportPreset) => {
		setMapping(edited.mapping);
		choosePreset(CUSTOM_PRESET);
		setEditedName(edited.name);
	};

	/**
	 * Finds the preset that fits a file, the current one first, or reads the
	 * settings from the file. Returns what to use, or null if that is unclear.
	 */
	const detectSettings = async (chosen: File): Promise<Choice | null> => {
		const choices: Choice[] = [
			{ preset, mapping: usedMapping },
			...savedPresets
				.filter((item) => item.id !== preset)
				.map((item) => ({ preset: item.id, mapping: item.mapping })),
			...(isCustom ? [] : [{ preset: CUSTOM_PRESET, mapping }]),
		].filter((choice) => hasAllColumns(choice.mapping));
		const candidates = choices.flatMap((choice) => {
			const config = buildConfig(choice.mapping);
			return config ? [{ ...choice, config }] : [];
		});

		let fitting: Choice | null = null;
		let message = m.import_detect_failed();
		try {
			const result = await detect.mutateAsync({
				file: chosen,
				presets: candidates.map((candidate) => candidate.config),
			});
			if (result.preset !== null) {
				fitting = candidates[result.preset];
				const { preset: id } = fitting;
				const saved = savedPresets.find((item) => item.id === id);
				message = saved
					? m.import_detect_preset({ name: saved.name })
					: m.import_detect_last();
			} else if (result.config) {
				const mapping = mappingFromConfig(result.config);
				fitting = { preset: CUSTOM_PRESET, mapping };
				message = m.import_detect_file();
			}
		} catch (error) {
			toastError(error);
		}
		if (latestFile.current !== chosen) return null;

		setDetected(message);
		if (fitting) {
			setPreset(fitting.preset);
			if (fitting.preset === CUSTOM_PRESET) setMapping(fitting.mapping);
			else setEditedName("");
		}
		return fitting;
	};

	const runPreview = async (
		chosen: File | null,
		choice: Choice,
		/** Those in the file, if known. */
		columns: readonly string[] = [],
	) => {
		setFormError(null);

		if (!chosen) {
			setFormError(m.import_file_required());
			return;
		}

		const config = buildConfig(choice.mapping);
		const invalid = mappingError(choice.mapping);
		if (!config || invalid) {
			setFormError(invalid);
			return;
		}

		// Every row would be skipped.
		if (
			columns.length > 0 &&
			!usedColumns(choice.mapping).every((name) => columns.includes(name))
		) {
			setFormError(m.import_columns_required());
			return;
		}

		setRemoved(new Set());
		try {
			await preview.mutateAsync({ file: chosen, config });
			saveImportChoice(choice.preset, choice.mapping);
		} catch (error) {
			toastError(error);
		}
	};

	const handlePreview = (event: React.FormEvent) => {
		event.preventDefault();
		void runPreview(file, { preset, mapping: usedMapping }, columnNames);
	};

	const chooseFile = async (
		chosen: File | null | undefined,
		autoPreview: boolean,
	) => {
		if (!chosen) return;
		if (!isCsvFile(chosen)) {
			toast.error(m.import_drop_not_csv({ name: chosen.name }));
			return;
		}
		latestFile.current = chosen;
		setFile(chosen);
		setFormError(null);
		setDetected(null);
		preview.reset();
		const choice = await detectSettings(chosen);
		if (choice && autoPreview) await runPreview(chosen, choice);
	};

	// A CSV dropped anywhere on the window (see CsvDropZone) is previewed
	// right away if it is clear how to read it.
	const takeDropped = useEffectEvent(() => {
		const dropped = takePendingImport();
		if (dropped) void chooseFile(dropped, true);
	});
	useEffect(() => {
		takeDropped();
		return subscribePendingImport(() => takeDropped());
	}, []);

	const handlePersist = async () => {
		// Import what was previewed, even if the mapping was edited since:
		// removed rows are identified by their position in that preview.
		if (!preview.data || !preview.variables) return;

		try {
			const result = await persist.mutateAsync({
				...preview.variables,
				excluded: [...removed],
			});
			toast.success(
				m.import_persist_success({
					created: String(result.created),
					duplicates: String(result.duplicates),
					skipped: String(result.skippedRows.length),
				}),
			);
			resetForm();
			await navigate({
				to: "/transactions",
				search: { month: currentMonth() },
			});
		} catch (error) {
			toastError(error);
		}
	};

	const resetForm = () => {
		latestFile.current = null;
		setFile(null);
		setDetected(null);
		setFormError(null);
		preview.reset();
	};

	const result = preview.data;
	const previewRows = useMemo<PreviewRow[]>(
		() =>
			(result?.transactions ?? [])
				.map((transaction, index) => ({ ...transaction, index }))
				.filter((row) => !removed.has(row.index)),
		[result, removed],
	);
	const newCount = previewRows.filter((row) => !row.duplicate).length;
	const duplicateCount = previewRows.length - newCount;
	const canPersist = newCount > 0 && !persist.isPending;

	const isPersisting = persist.isPending;
	const busy = detect.isPending || preview.isPending || isPersisting;
	const columns = useMemo<DataTableColumnDef<PreviewRow, unknown>[]>(
		() => [
			...previewColumns,
			{
				id: "remove",
				header: () => <DataTableHead style={{ width: 64 }} />,
				size: 64,
				cell: (info) => {
					const { index, description, duplicate } = info.row.original;
					const label = m.import_remove_row({ description });
					return (
						<DataTableCell
							className="text-right"
							style={{ width: info.column.getSize() }}
						>
							{/* Already imported rows are skipped anyway. */}
							{!duplicate && (
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={label}
									title={label}
									disabled={isPersisting}
									onClick={() =>
										setRemoved((current) => new Set(current).add(index))
									}
								>
									<X />
								</Button>
							)}
						</DataTableCell>
					);
				},
			},
		],
		[isPersisting],
	);

	const previewTable = useTable({
		features: dataTableFeatures,
		data: previewRows,
		columns,
	});

	const skippedTable = useTable({
		features: dataTableFeatures,
		data: result?.skippedRows ?? [],
		columns: skippedColumns,
	});

	return (
		<Page>
			{saveOpen && (
				<PresetDialog
					title={m.import_preset_save_title()}
					description={m.import_preset_save_body()}
					initialName={editedName}
					savedPresets={savedPresets}
					onSave={savePreset}
					onCancel={() => setSaveOpen(false)}
				/>
			)}
			<PageHeader title={m.import_title()} description={m.import_subtitle()} />

			<Card className="mt-8">
				<CardHeader>
					<CardTitle>{m.import_config_title()}</CardTitle>
					<CardDescription>{m.import_config_subtitle()}</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={handlePreview} className="grid gap-6">
						<div className="grid gap-2">
							<span className="text-sm font-medium">{m.import_file()}</span>
							<label
								htmlFor="import-file"
								onDragOver={(event) => {
									event.preventDefault();
									setDragging(true);
								}}
								onDragLeave={() => setDragging(false)}
								onDrop={() => setDragging(false)}
								className={cn(
									"flex cursor-pointer flex-col items-center gap-2 rounded-[calc(var(--radius)*1.6)] border-2 border-dashed px-6 py-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50",
									dragging && "border-primary bg-primary/5",
								)}
							>
								<FileUp
									className="size-6 text-muted-foreground"
									aria-hidden="true"
								/>
								<span className="font-medium [overflow-wrap:anywhere]">
									{file ? file.name : m.import_drop_here()}
								</span>
								<span className="text-sm text-muted-foreground">
									{file ? m.import_drop_replace() : m.import_drop_hint()}
								</span>
								<input
									id="import-file"
									type="file"
									accept=".csv,.txt,text/csv"
									className="sr-only"
									onChange={(event) => {
										void chooseFile(event.target.files?.[0], false);
										event.target.value = "";
									}}
								/>
							</label>
							<p
								aria-live="polite"
								className="text-sm text-muted-foreground empty:hidden"
							>
								{detected}
							</p>
						</div>

						{savedPresets.length > 0 && (
							<div className="grid gap-2">
								<Label htmlFor="import-preset">{m.import_preset()}</Label>
								<Select
									value={preset}
									onValueChange={(value) => {
										// Radix reports "" while a just saved preset is not listed yet.
										if (value) choosePreset(value);
									}}
									disabled={busy}
								>
									<SelectTrigger id="import-preset" className="w-full">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{savedPresets.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.name}
											</SelectItem>
										))}
										<SelectItem value={CUSTOM_PRESET}>
											{m.import_preset_custom()}
										</SelectItem>
									</SelectContent>
								</Select>
								<div className="flex gap-2">
									{savedPreset && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={busy}
											onClick={() => editPreset(savedPreset)}
										>
											<Pencil />
											{m.import_preset_edit()}
										</Button>
									)}
									<Button asChild variant="ghost" size="sm">
										<Link to="/settings/import-presets">
											<Settings2 />
											{m.import_presets_manage()}
										</Link>
									</Button>
								</div>
							</div>
						)}

						{isCustom && (
							<>
								<ImportMappingFields
									mapping={mapping}
									columns={columnNames}
									onChange={change}
									hint={
										<p
											aria-live="polite"
											className="-mt-3 text-xs text-muted-foreground"
										>
											{!file
												? m.import_columns_no_file()
												: columnQuery.isPending
													? null
													: columnNames.length >= MIN_COLUMNS
														? m.import_columns_found({
																count: String(columnNames.length),
															})
														: m.import_columns_check()}
										</p>
									}
								/>

								<Button
									type="button"
									variant="outline"
									className="justify-self-start"
									disabled={busy}
									onClick={openSave}
								>
									<Save />
									{m.import_preset_save()}
								</Button>
							</>
						)}

						{formError && (
							<p className="text-sm text-destructive">{formError}</p>
						)}

						<div className="flex items-center gap-4">
							<Button type="submit" disabled={busy}>
								<Upload />
								{m.import_preview_button()}
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>

			{result && (
				<Card className="mt-8">
					<CardHeader>
						<CardTitle>{m.import_preview_title()}</CardTitle>
						<CardDescription>
							{duplicateCount > 0
								? m.import_preview_subtitle_duplicates({
										count: newCount,
										duplicates: duplicateCount,
									})
								: m.import_preview_subtitle({
										count: result.transactions.length,
									})}
						</CardDescription>
					</CardHeader>
					<CardContent className="px-0">
						{result.transactions.length > 0 ? (
							<DataTable table={previewTable} />
						) : (
							<p className="px-6 text-center text-muted-foreground">
								{m.import_preview_empty()}
							</p>
						)}
					</CardContent>
					{result.transactions.length > 0 && (
						<CardContent className="flex flex-wrap items-center gap-3 border-t pt-6">
							<Button
								onClick={handlePersist}
								disabled={!canPersist}
								variant="default"
							>
								<Database />
								{newCount > 0
									? m.import_persist_new({ count: newCount })
									: m.import_nothing_new()}
							</Button>
							{removed.size > 0 && (
								<Button
									type="button"
									variant="outline"
									disabled={isPersisting}
									onClick={() => setRemoved(new Set())}
								>
									<Undo2 />
									{m.import_restore_removed({ count: removed.size })}
								</Button>
							)}
						</CardContent>
					)}
				</Card>
			)}

			{result && result.skippedRows.length > 0 && (
				<Card className="mt-8">
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<AlertTriangle className="size-4 text-destructive" />
							{m.import_skipped_title()}
						</CardTitle>
						<CardDescription>
							{m.import_skipped_subtitle({
								count: result.skippedRows.length,
							})}
						</CardDescription>
					</CardHeader>
					<CardContent className="px-0">
						<DataTable table={skippedTable} />
					</CardContent>
				</Card>
			)}
		</Page>
	);
}
