import type { ReactNode } from "react";
import { ImportColumnField } from "#/components/import-column-field";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import type { AmountMode, Mapping } from "#/lib/import-presets";
import { m } from "#/paraglide/messages";

/** The fields for how a CSV file maps to transactions. */
export function ImportMappingFields({
	mapping,
	columns = [],
	hint,
	onChange,
}: {
	mapping: Mapping;
	/** The columns of the chosen file, if there is one. */
	columns?: readonly string[];
	/** Shown below the delimiter and header row. */
	hint?: ReactNode;
	onChange: (fields: Partial<Mapping>) => void;
}) {
	return (
		<>
			<div className="grid grid-cols-2 gap-4">
				<div className="grid gap-2">
					<Label htmlFor="import-delimiter">{m.import_delimiter()}</Label>
					<Input
						id="import-delimiter"
						value={mapping.delimiter}
						onChange={(event) => onChange({ delimiter: event.target.value })}
					/>
				</div>
				<div className="grid gap-2">
					<Label htmlFor="import-header-row">{m.import_header_row()}</Label>
					<Input
						id="import-header-row"
						type="number"
						min="0"
						value={mapping.headerRowIndex}
						onChange={(event) =>
							onChange({ headerRowIndex: event.target.value })
						}
					/>
				</div>
			</div>

			{hint}

			<div className="grid grid-cols-2 gap-4">
				<ImportColumnField
					id="import-date-column"
					label={m.import_date_column()}
					value={mapping.dateColumn}
					columns={columns}
					onChange={(dateColumn) => onChange({ dateColumn })}
				/>
				<div className="grid gap-2">
					<Label htmlFor="import-date-format">{m.import_date_format()}</Label>
					<Input
						id="import-date-format"
						value={mapping.dateFormat}
						onChange={(event) => onChange({ dateFormat: event.target.value })}
						placeholder="dd.MM.yyyy"
					/>
				</div>
			</div>

			<ImportColumnField
				id="import-description-column"
				label={m.import_description_column()}
				value={mapping.descriptionColumn}
				columns={columns}
				onChange={(descriptionColumn) => onChange({ descriptionColumn })}
			/>

			<div className="grid gap-2">
				<Label htmlFor="import-amount-mode">{m.import_amount_mode()}</Label>
				<Select
					value={mapping.amountMode}
					onValueChange={(value) =>
						onChange({ amountMode: value as AmountMode })
					}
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

			{mapping.amountMode === "single" ? (
				<ImportColumnField
					id="import-amount-column"
					label={m.import_amount_column()}
					value={mapping.amountColumn}
					columns={columns}
					onChange={(amountColumn) => onChange({ amountColumn })}
				/>
			) : (
				<div className="grid grid-cols-2 gap-4">
					<ImportColumnField
						id="import-credit-column"
						label={m.import_credit_column()}
						value={mapping.creditColumn}
						columns={columns}
						onChange={(creditColumn) => onChange({ creditColumn })}
					/>
					<ImportColumnField
						id="import-debit-column"
						label={m.import_debit_column()}
						value={mapping.debitColumn}
						columns={columns}
						onChange={(debitColumn) => onChange({ debitColumn })}
					/>
				</div>
			)}

			<div className="grid gap-2">
				<Label htmlFor="import-decimal-separator">
					{m.import_decimal_separator()}
				</Label>
				<Input
					id="import-decimal-separator"
					value={mapping.decimalSeparator}
					onChange={(event) =>
						onChange({ decimalSeparator: event.target.value })
					}
					className="w-24"
				/>
			</div>
		</>
	);
}
