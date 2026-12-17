import type { CSSProperties } from "react";
import { AnimatedNumber } from "#/components/animated-number";

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that fills to `share` (0–1) with the percentage in its middle. */
export function SavingsRing({
	share,
	label,
}: {
	share: number;
	label: string;
}) {
	const clamped = Math.max(0, Math.min(1, share));
	const offset = CIRCUMFERENCE * (1 - clamped);
	return (
		<div className="relative size-32 shrink-0">
			<svg
				viewBox="0 0 128 128"
				role="img"
				aria-label={label}
				className="size-32"
			>
				<circle
					cx="64"
					cy="64"
					r={RADIUS}
					fill="none"
					stroke="var(--track)"
					strokeWidth="14"
				/>
				<circle
					className="ring-fill"
					cx="64"
					cy="64"
					r={RADIUS}
					fill="none"
					stroke={share < 0 ? "var(--expense)" : "var(--primary)"}
					strokeWidth="14"
					strokeLinecap="round"
					strokeDasharray={CIRCUMFERENCE}
					strokeDashoffset={offset}
					transform="rotate(-90 64 64)"
					style={{ "--ring-full": CIRCUMFERENCE } as CSSProperties}
				/>
			</svg>
			<AnimatedNumber
				value={Math.round(share * 100)}
				format={(value) => `${Math.round(value)}%`}
				className="font-figures absolute inset-0 grid place-items-center text-2xl font-semibold"
			/>
		</div>
	);
}
