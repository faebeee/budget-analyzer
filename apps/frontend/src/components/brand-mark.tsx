import { cn } from "#/lib/utils";

/**
 * The app's mark: three budget bars on a ledger-green tile. With `animated`
 * the bars rise one after another (see `.brand-mark-animated` in motion.css).
 */
export function BrandMark({
	className,
	animated = false,
}: {
	className?: string;
	animated?: boolean;
}) {
	return (
		<svg
			viewBox="0 0 32 32"
			aria-hidden="true"
			className={cn("shrink-0", animated && "brand-mark-animated", className)}
		>
			<rect width="32" height="32" rx="9" fill="var(--primary)" />
			<rect
				data-bar="1"
				x="8"
				y="14"
				width="4.5"
				height="11"
				rx="2.25"
				fill="var(--primary-foreground)"
				opacity="0.7"
			/>
			<rect
				data-bar="2"
				x="13.75"
				y="7"
				width="4.5"
				height="18"
				rx="2.25"
				fill="var(--primary-foreground)"
			/>
			<rect
				data-bar="3"
				x="19.5"
				y="11"
				width="4.5"
				height="14"
				rx="2.25"
				fill="var(--primary-foreground)"
				opacity="0.85"
			/>
		</svg>
	);
}
