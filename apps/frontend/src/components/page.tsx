import type { ReactNode } from "react";
import { cn } from "#/lib/utils";

/**
 * Pages span the whole window on laptop screens. The cap only applies on
 * large external monitors, where full-width lines would get too long.
 */
const PAGE_WIDTH = "max-w-[120rem]";

/**
 * Frame for every page. `data-page` lets a route change animate the page
 * content on its own while the top bar stays put (see motion.css). A page
 * with pages inside is `still`, and marks the part that changes itself.
 */
export function Page({
	className,
	still = false,
	children,
}: {
	className?: string;
	still?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			data-page={still ? undefined : true}
			className={cn(
				"mx-auto w-full px-6 pt-4 pb-16 md:px-10",
				PAGE_WIDTH,
				className,
			)}
		>
			{children}
		</div>
	);
}

export function PageHeader({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-8">
			<div className="min-w-0">
				<h1 className="font-display text-[2.375rem] leading-[1.05] font-semibold tracking-[-0.035em]">
					{title}
				</h1>
				{description && (
					<p className="mt-2.5 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
						{description}
					</p>
				)}
			</div>
			{actions && (
				<div className="flex flex-wrap items-center gap-2.5">{actions}</div>
			)}
		</header>
	);
}

/**
 * Content that belongs to the selected month or year. When the period
 * changes it slides in from the direction of travel.
 */
export function PeriodBody({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div data-period-body className={className}>
			{children}
		</div>
	);
}

/** A titled group of content inside a page. */
export function Section({
	title,
	description,
	actions,
	className,
	children,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	return (
		<section className={cn("mt-12", className)}>
			<div className="mb-4 flex flex-wrap items-end justify-between gap-4">
				<div className="min-w-0">
					<h2 className="font-display text-xl font-semibold tracking-[-0.02em]">
						{title}
					</h2>
					{description && (
						<p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
							{description}
						</p>
					)}
				</div>
				{actions}
			</div>
			{children}
		</section>
	);
}

/** Loading, error and empty messages inside a section. */
export function Notice({
	tone = "muted",
	children,
}: {
	tone?: "muted" | "error";
	children: ReactNode;
}) {
	return (
		<p
			className={cn(
				"rounded-xl border border-dashed px-6 py-10 text-center text-sm",
				tone === "error" ? "text-destructive" : "text-muted-foreground",
			)}
		>
			{children}
		</p>
	);
}
