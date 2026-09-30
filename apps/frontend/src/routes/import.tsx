import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTable } from "@tanstack/react-table";
import { AlertTriangle, Database, Upload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { ImportConfig, ParsedTransaction, SkippedRow } from "#/api/import";
import {
	DataTable,
	DataTableCell,
	type DataTableColumnDef,
	DataTableHead,
	dataTableFeatures,
} from "#/components/data-table";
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
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/import")({
	component: ImportPage,
});

type AmountMode = "single" | "creditDebit";

function currentMonth(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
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

const previewColumns: DataTableColumnDef<ParsedTransaction, unknown>[] = [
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
				className="font-medium"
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
				className="text-right"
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

	const [file, setFile] = useState<File | null>(null);
	const [delimiter, setDelimiter] = useState(";");
	const [headerRowIndex, setHeaderRowIndex] = useState("6");
	const [dateColumn, setDateColumn] = useState("Date");
	const [dateFormat, setDateFormat] = useState("dd.MM.yyyy");
	const [descriptionColumn, setDescriptionColumn] =
		useState("Notification text");
	const [amountMode, setAmountMode] = useState<AmountMode>("creditDebit");
	const [amountColumn, setAmountColumn] = useState("Amount");
	const [creditColumn, setCreditColumn] = useState("Credit in CHF");
	const [debitColumn, setDebitColumn] = useState("Debit in CHF");
	const [decimalSeparator, setDecimalSeparator] = useState(".");
	const [formError, setFormError] = useState<string | null>(null);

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

	const handlePreview = async (event: React.FormEvent) => {
		event.preventDefault();
		setFormError(null);

		if (!file) {
			setFormError(m.import_file_required());
			return;
		}

		if (!config) {
			setFormError(m.import_header_row_invalid());
			return;
		}

		try {
			await preview.mutateAsync({ file, config });
		} catch (error) {
			toast.error(error instanceof ApiError ? error.message : String(error));
		}
	};

	const handlePersist = async () => {
		if (!file || !config) return;

		try {
			const result = await persist.mutateAsync({ file, config });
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
		setDelimiter(";");
		setHeaderRowIndex("6");
		setDateColumn("Date");
		setDateFormat("dd.MM.yyyy");
		setDescriptionColumn("Notification text");
		setAmountMode("creditDebit");
		setAmountColumn("Amount");
		setCreditColumn("Credit in CHF");
		setDebitColumn("Debit in CHF");
		setDecimalSeparator(".");
		setFormError(null);
		preview.reset();
	};

	const result = preview.data;
	const canPersist = Boolean(
		result && result.transactions.length > 0 && !persist.isPending,
	);

	const previewTable = useTable({
		features: dataTableFeatures,
		data: result?.transactions ?? [],
		columns: previewColumns,
	});

	const skippedTable = useTable({
		features: dataTableFeatures,
		data: result?.skippedRows ?? [],
		columns: skippedColumns,
	});

	return (
		<div className="mx-auto max-w-4xl p-8">
			<div>
				<h1 className="text-2xl font-semibold">{m.import_title()}</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					{m.import_subtitle()}
				</p>
			</div>

			<Card className="mt-8">
				<CardHeader>
					<CardTitle>{m.import_config_title()}</CardTitle>
					<CardDescription>{m.import_config_subtitle()}</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={handlePreview} className="grid gap-6">
						<div className="grid gap-2">
							<Label htmlFor="import-file">{m.import_file()}</Label>
							<Input
								id="import-file"
								type="file"
								accept=".csv,text/csv"
								onChange={(event) => setFile(event.target.files?.[0] ?? null)}
							/>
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
							{m.import_preview_subtitle({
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
						<CardContent className="border-t pt-6">
							<Button
								onClick={handlePersist}
								disabled={!canPersist}
								variant="default"
							>
								<Database />
								{m.import_persist_button()}
							</Button>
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
		</div>
	);
}
