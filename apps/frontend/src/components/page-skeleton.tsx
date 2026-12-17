import type { CSSProperties } from "react";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

function Block({ className, index }: { className?: string; index: number }) {
	return (
		<div
			className={cn(
				"skeleton-shimmer rounded-[calc(var(--radius)*2.2)] bg-muted",
				className,
			)}
			style={{ "--i": index } as CSSProperties}
		/>
	);
}

/**
 * Placeholder shapes shown while a page's data loads, laid out like the page
 * itself so nothing jumps when the content arrives.
 */
export function PageSkeleton({
	variant = "tiles",
}: {
	variant?: "tiles" | "list";
}) {
	return (
		<output aria-busy="true" className="flex flex-col gap-4">
			<span className="sr-only">{m.loading()}</span>
			{variant === "tiles" ? (
				<>
					<div className="flex flex-wrap gap-4">
						<Block index={0} className="h-80 flex-[2_1_32rem]" />
						<Block index={1} className="h-80 flex-[1_1_18rem]" />
					</div>
					<Block index={2} className="h-16 rounded-full" />
					<div className="flex flex-wrap gap-4">
						<Block index={3} className="h-72 flex-[3_1_32rem]" />
						<Block index={4} className="h-72 flex-[2_1_18rem]" />
					</div>
				</>
			) : (
				<>
					<div className="flex flex-wrap gap-4">
						<Block index={0} className="h-64 flex-[3_1_30rem]" />
						<Block index={1} className="h-64 flex-[2_1_18rem]" />
					</div>
					<Block index={2} className="h-12 rounded-full" />
					{[3, 4, 5].map((index) => (
						<Block key={index} index={index} className="h-44" />
					))}
				</>
			)}
		</output>
	);
}
