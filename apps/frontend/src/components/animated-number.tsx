import { useEffect, useLayoutEffect, useRef } from "react";

const DURATION_MS = 900;

function easeOutQuart(t: number): number {
	return 1 - (1 - t) ** 4;
}

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Counts up (or down) to `value` whenever it changes. Assistive technology
 * only ever reads the final value; the moving digits are hidden from it.
 */
export function AnimatedNumber({
	value,
	format,
	className,
}: {
	value: number;
	format: (value: number) => string;
	className?: string;
}) {
	const displayRef = useRef<HTMLSpanElement>(null);
	const shownRef = useRef(0);
	const formatRef = useRef(format);
	useLayoutEffect(() => {
		formatRef.current = format;
	});

	// Paint the starting value before the first frame so it never flashes the
	// final amount first.
	useLayoutEffect(() => {
		const element = displayRef.current;
		if (!element) return;
		const start = prefersReducedMotion() ? value : shownRef.current;
		element.textContent = formatRef.current(start);
	}, [value]);

	useEffect(() => {
		const element = displayRef.current;
		if (!element) return;
		const from = shownRef.current;
		if (prefersReducedMotion() || from === value) {
			shownRef.current = value;
			element.textContent = formatRef.current(value);
			return;
		}
		let frame = 0;
		const startedAt = performance.now();
		const tick = (now: number) => {
			const progress = Math.min(1, (now - startedAt) / DURATION_MS);
			const current = from + (value - from) * easeOutQuart(progress);
			shownRef.current = current;
			element.textContent = formatRef.current(current);
			if (progress < 1) frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [value]);

	return (
		<span className={className}>
			<span ref={displayRef} aria-hidden="true" />
			<span className="sr-only">{format(value)}</span>
		</span>
	);
}
