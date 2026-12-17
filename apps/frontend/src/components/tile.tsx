import type { CSSProperties, ReactNode } from "react";
import { cn } from "#/lib/utils";

/**
 * A rounded panel of the overview grid. `index` staggers its entrance
 * (see `.rise-in` in motion.css).
 */
export function Tile({
	index = 0,
	className,
	children,
	labelledBy,
	label,
	as: Component = "section",
}: {
	index?: number;
	className?: string;
	children: ReactNode;
	labelledBy?: string;
	label?: string;
	as?: "section" | "div" | "article";
}) {
	return (
		<Component
			data-slot="tile"
			aria-labelledby={labelledBy}
			aria-label={label}
			className={cn(
				"rise-in min-w-0 rounded-[calc(var(--radius)*2.2)] border bg-card p-6 text-card-foreground",
				className,
			)}
			style={{ "--i": index } as CSSProperties}
		>
			{children}
		</Component>
	);
}

/** Heading row of a tile: a title and an optional aside or link. */
export function TileHeader({
	id,
	title,
	aside,
	className,
}: {
	id?: string;
	title: ReactNode;
	aside?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={cn(
				"flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1",
				className,
			)}
		>
			<h2
				id={id}
				className="font-display text-lg font-semibold tracking-[-0.02em]"
			>
				{title}
			</h2>
			{aside && <div className="text-sm text-muted-foreground">{aside}</div>}
		</div>
	);
}
