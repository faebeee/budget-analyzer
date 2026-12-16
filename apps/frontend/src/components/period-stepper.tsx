import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "#/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { m } from "#/paraglide/messages";

/**
 * Steps through months or years. `options` are sorted newest first, as the
 * backend returns them. The slide direction of the page content follows from
 * the values themselves (see `periodTransitionTypes` in router.tsx).
 */
export function PeriodStepper({
	value,
	options,
	format,
	onChange,
	label,
}: {
	value: string;
	options: string[];
	format: (value: string) => string;
	onChange: (value: string) => void;
	label: string;
}) {
	const index = options.indexOf(value);
	const older = index >= 0 ? options[index + 1] : undefined;
	const newer = index > 0 ? options[index - 1] : undefined;

	return (
		<div className="inline-flex items-center gap-0.5 rounded-full border bg-card p-1 shadow-xs">
			<Button
				variant="ghost"
				size="icon"
				className="size-8 rounded-full"
				disabled={!older}
				aria-label={m.period_previous()}
				onClick={() => older && onChange(older)}
			>
				<ChevronLeft />
			</Button>
			<Select value={value} onValueChange={onChange}>
				<SelectTrigger
					aria-label={label}
					className="h-8 min-w-40 justify-center gap-2 rounded-full border-0 bg-transparent px-3 font-display text-base font-semibold tracking-[-0.01em] shadow-none hover:bg-muted dark:bg-transparent dark:hover:bg-muted"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option} value={option}>
							{format(option)}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Button
				variant="ghost"
				size="icon"
				className="size-8 rounded-full"
				disabled={!newer}
				aria-label={m.period_next()}
				onClick={() => newer && onChange(newer)}
			>
				<ChevronRight />
			</Button>
		</div>
	);
}
