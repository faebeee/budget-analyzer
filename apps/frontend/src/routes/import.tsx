import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import {
	AlertTriangle,
	Database,
	FileUp,
	Undo2,
	Upload,
	X,
} from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import type { ImportConfig, ParsedTransaction, SkippedRow } from "#/api/import";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { useImportPersist, useImportPreview } from "#/hooks/use-import";
import { ApiError } from "#/lib/api-client";
import { formatCurrency } from "#/lib/format";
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

type AmountMode = "single" | "creditDebit";

/** The column mapping, remembered on this device after each preview. */
interface Mapping {
	delimiter: string;
	headerRowIndex: string;
	dateColumn: string;
	dateFormat: string;
	descriptionColumn: string;
	amountMode: AmountMode;
	amountColumn: string;
	creditColumn: string;
	debitColumn: string;
	decimalSeparator: string;
}

const MAPPING_KEY = "import-mapping";

const DEFAULT_MAPPING: Mapping = {
	delimiter: ";",
	headerRowIndex: "6",
	dateColumn: "Date",
	dateFormat: "dd.MM.yyyy",
	descriptionColumn: "Notification text",
	amountMode: "creditDebit",
	amountColumn: "Amount",
	creditColumn: "Credit in CHF",
	debitColumn: "Debit in CHF",
	decimalSeparator: ".",
};

function loadMapping(): Mapping {
	try {
		const saved = JSON.parse(localStorage.getItem(MAPPING_KEY) ?? "null");
		if (saved && typeof saved === "object") {
			const fields: Record<string, string> = { ...DEFAULT_MAPPING };
			for (const key of Object.keys(DEFAULT_MAPPING)) {
				if (typeof saved[key] === "string") fields[key] = saved[key];
			}
			return {
				...(fields as unknown as Mapping),
				amountMode: fields.amountMode === "single" ? "single" : "creditDebit",
			};
		}
	} catch {
		// Unreadable: start from the defaults.
	}
	return DEFAULT_MAPPING;
}

function saveMapping(mapping: Mapping) {
	try {
		localStorage.setItem(MAPPING_KEY, JSON.stringify(mapping));
	} catch {
		// Storage unavailable: the mapping is simply not remembered.
	}
}

function buildConfig(
	delimiter: string,
	headerRowIndex: string,
	dateColumn: string,
	dateFormat: string,
	descriptionColumn: string,
	decimalSeparator: string,
	amountMode: AmountMode,
	amountColumn: string,
	creditColumn: string,
	debitColumn: string,
): ImportConfig | null {
	const headerRowIndexNumber = Number(headerRowIndex);
	if (!Number.isInteger(headerRowIndexNumber) || headerRowIndexNumber < 0) {
		return null;
	}

	return {
		delimiter,
		headerRowIndex: headerRowIndexNumber,
		dateColumn,
		dateFormat,
		descriptionColumn,
		decimalSeparator,
		...(amountMode === "single"
			? { amountColumn }
			: { creditColumn, debitColumn }),
	};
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
			<DataTableHead style={{ width: 360 }}>
				{m.transaction_description()}
			</DataTableHead>
		),
		size: 360,
		minSize: 160,
		cell: (info) => (
			<DataTableCell
				className={cn(
					"font-medium",
					info.row.original.duplicate && "text-muted-foreground",
				)}
				style={{ width: info.column.getSize() }}
			>
				{info.getValue() as string}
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
	const preview = useImportPreview();
	const persist = useImportPersist();
	const navigate = useNavigate();

	const [initial] = useState(loadMapping);
	const [file, setFile] = useState<File | null>(null);
	const [delimiter, setDelimiter] = useState(initial.delimiter);
	const [headerRowIndex, setHeaderRowIndex] = useState(initial.headerRowIndex);
	const [dateColumn, setDateColumn] = useState(initial.dateColumn);
	const [dateFormat, setDateFormat] = useState(initial.dateFormat);
	const [descriptionColumn, setDescriptionColumn] = useState(
		initial.descriptionColumn,
	);
	const [amountMode, setAmountMode] = useState<AmountMode>(initial.amountMode);
	const [amountColumn, setAmountColumn] = useState(initial.amountColumn);
	const [creditColumn, setCreditColumn] = useState(initial.creditColumn);
	const [debitColumn, setDebitColumn] = useState(initial.debitColumn);
	const [decimalSeparator, setDecimalSeparator] = useState(
		initial.decimalSeparator,
	);
	const [formError, setFormError] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);
	/** Positions of the previewed transactions the user removed. */
	const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
	const mapping: Mapping = {
		delimiter,
		headerRowIndex,
		dateColumn,
		dateFormat,
		descriptionColumn,
		amountMode,
		amountColumn,
		creditColumn,
		debitColumn,
		decimalSeparator,
	};

	const config = buildConfig(
		delimiter,
		headerRowIndex,
		dateColumn,
		dateFormat,
		descriptionColumn,
		decimalSeparator,
		amountMode,
		amountColumn,
		creditColumn,
		debitColumn,
	);

	const runPreview = async (chosen: File | null) => {
		setFormError(null);

		if (!chosen) {
			setFormError(m.import_file_required());
			return;
		}

		if (!config) {
			setFormError(m.import_header_row_invalid());
			return;
		}

		setRemoved(new Set());
		try {
			await preview.mutateAsync({ file: chosen, config });
			saveMapping(mapping);
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const handlePreview = (event: React.FormEvent) => {
		event.preventDefault();
		void runPreview(file);
	};

	const chooseFile = (
		chosen: File | null | undefined,
		autoPreview: boolean,
	) => {
		if (!chosen) return;
		if (!isCsvFile(chosen)) {
			toast.error(m.import_drop_not_csv({ name: chosen.name }));
			return;
		}
		setFile(chosen);
		preview.reset();
		if (autoPreview) void runPreview(chosen);
	};

	// A CSV dropped anywhere on the window (see CsvDropZone) is previewed
	// right away with the remembered mapping.
	const takeDropped = useEffectEvent(() => {
		const dropped = takePendingImport();
		if (dropped) chooseFile(dropped, true);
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
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const resetForm = () => {
		setFile(null);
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
										chooseFile(event.target.files?.[0], false);
										event.target.value = "";
									}}
								/>
							</label>
						</div>

						<div className="grid grid-cols-2 gap-4">
							<div className="grid gap-2">
								<Label htmlFor="import-delimiter">{m.import_delimiter()}</Label>
								<Input
									id="import-delimiter"
									value={delimiter}
									onChange={(event) => setDelimiter(event.target.value)}
								/>
							</div>
							<div className="grid gap-2">
								<Label htmlFor="import-header-row">
									{m.import_header_row()}
								</Label>
								<Input
									id="import-header-row"
									type="number"
									min="0"
									value={headerRowIndex}
									onChange={(event) => setHeaderRowIndex(event.target.value)}
								/>
							</div>
						</div>

						<div className="grid grid-cols-2 gap-4">
							<div className="grid gap-2">
								<Label htmlFor="import-date-column">
									{m.import_date_column()}
								</Label>
								<Input
									id="import-date-column"
									value={dateColumn}
									onChange={(event) => setDateColumn(event.target.value)}
								/>
							</div>
							<div className="grid gap-2">
								<Label htmlFor="import-date-format">
									{m.import_date_format()}
								</Label>
								<Input
									id="import-date-format"
									value={dateFormat}
									onChange={(event) => setDateFormat(event.target.value)}
									placeholder="dd.MM.yyyy"
								/>
							</div>
						</div>

						<div className="grid gap-2">
							<Label htmlFor="import-description-column">
								{m.import_description_column()}
							</Label>
							<Input
								id="import-description-column"
								value={descriptionColumn}
								onChange={(event) => setDescriptionColumn(event.target.value)}
							/>
						</div>

						<div className="grid gap-2">
							<Label htmlFor="import-amount-mode">
								{m.import_amount_mode()}
							</Label>
							<Select
								value={amountMode}
								onValueChange={(value) => setAmountMode(value as AmountMode)}
							>
								<SelectTrigger id="import-amount-mode" className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="single">
										{m.import_amount_mode_single()}
									</SelectItem>
									<SelectItem value="creditDebit">
										{m.import_amount_mode_credit_debit()}
									</SelectItem>
								</SelectContent>
							</Select>
						</div>

						{amountMode === "single" ? (
							<div className="grid gap-2">
								<Label htmlFor="import-amount-column">
									{m.import_amount_column()}
								</Label>
								<Input
									id="import-amount-column"
									value={amountColumn}
									onChange={(event) => setAmountColumn(event.target.value)}
								/>
							</div>
						) : (
							<div className="grid grid-cols-2 gap-4">
								<div className="grid gap-2">
									<Label htmlFor="import-credit-column">
										{m.import_credit_column()}
									</Label>
									<Input
										id="import-credit-column"
										value={creditColumn}
										onChange={(event) => setCreditColumn(event.target.value)}
									/>
								</div>
								<div className="grid gap-2">
									<Label htmlFor="import-debit-column">
										{m.import_debit_column()}
									</Label>
									<Input
										id="import-debit-column"
										value={debitColumn}
										onChange={(event) => setDebitColumn(event.target.value)}
									/>
								</div>
							</div>
						)}

						<div className="grid gap-2">
							<Label htmlFor="import-decimal-separator">
								{m.import_decimal_separator()}
							</Label>
							<Input
								id="import-decimal-separator"
								value={decimalSeparator}
								onChange={(event) => setDecimalSeparator(event.target.value)}
								className="w-24"
							/>
						</div>

						{formError && (
							<p className="text-sm text-destructive">{formError}</p>
						)}

						<div className="flex items-center gap-4">
							<Button
								type="submit"
								disabled={preview.isPending || persist.isPending}
							>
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
