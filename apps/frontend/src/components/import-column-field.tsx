import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { m } from "#/paraglide/messages";

/**
 * Which column of the CSV file to use: a list of those in the file or, while
 * they aren't known, a text field.
 */
export function ImportColumnField({
	id,
	label,
	value,
	columns,
	onChange,
}: {
	id: string;
	label: string;
	value: string;
	/** The names in the header row; empty while unknown. */
	columns: readonly string[];
	onChange: (value: string) => void;
}) {
	const hintId = `${id}-hint`;
	const missing = columns.length > 0 && !columns.includes(value);

	return (
		<div className="grid content-start gap-2">
			<Label htmlFor={id}>{label}</Label>
			{columns.length > 0 ? (
				<Select
					value={missing ? "" : value}
					onValueChange={(chosen) => {
						// Radix reports "" when the list changes under it.
						if (chosen) onChange(chosen);
					}}
				>
					<SelectTrigger
						id={id}
						className="w-full min-w-0"
						aria-invalid={missing && value !== ""}
						aria-describedby={missing && value ? hintId : undefined}
					>
						<SelectValue placeholder={m.import_column_choose()} />
					</SelectTrigger>
					<SelectContent>
						{columns.map((column) => (
							<SelectItem key={column} value={column}>
								{column}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			) : (
				<Input
					id={id}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
			{missing && value && (
				<p
					id={hintId}
					className="text-xs text-destructive [overflow-wrap:anywhere]"
				>
					{m.import_column_missing({ name: value })}
				</p>
			)}
		</div>
	);
}
