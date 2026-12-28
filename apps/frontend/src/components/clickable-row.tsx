import type { ComponentProps, MouseEvent } from "react";
import { cn } from "#/lib/utils";

/**
 * A table row that acts as a whole when clicked, except on controls inside it
 * (a category select, a delete button). Put a `RowButton` with the same action
 * in one of its cells for keyboards and screen readers.
 */
export function ClickableRow({
	onActivate,
	className,
	...props
}: Omit<ComponentProps<"tr">, "onClick"> & { onActivate: () => void }) {
	const handleClick = (event: MouseEvent<HTMLTableRowElement>) => {
		const target = event.target as Element;
		// Clicks in a select's menu bubble up here through its React portal.
		if (!event.currentTarget.contains(target)) return;
		if (target.closest("button, a, input, select")) return;
		onActivate();
	};
	return (
		<tr
			className={cn(
				"cursor-pointer transition-colors hover:bg-muted/50",
				className,
			)}
			onClick={handleClick}
			{...props}
		/>
	);
}

/** The row's action as a real button, looking like plain text. */
export function RowButton({ className, ...props }: ComponentProps<"button">) {
	return (
		<button
			type="button"
			className={cn(
				"cursor-pointer rounded-sm text-left [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
				className,
			)}
			{...props}
		/>
	);
}
