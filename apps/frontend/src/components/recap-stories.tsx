import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { m } from "#/paraglide/messages";

export interface RecapSlide {
	kicker: string;
	headline: string;
	body: string;
	tone: "primary" | "expense" | "light" | "dark";
}

const SLIDE_MS = 5000;
const TICK_MS = 80;

const TONES: Record<RecapSlide["tone"], { bg: string; fg: string }> = {
	primary: { bg: "var(--primary)", fg: "var(--primary-foreground)" },
	expense: { bg: "var(--expense)", fg: "var(--background)" },
	light: { bg: "var(--foreground)", fg: "var(--background)" },
	dark: { bg: "var(--secondary)", fg: "var(--secondary-foreground)" },
};

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The month told as a few full-bleed slides that advance on their own, like
 * stories. Paused from the start when the person prefers reduced motion.
 */
export function RecapStories({ slides }: { slides: RecapSlide[] }) {
	const [index, setIndex] = useState(0);
	const [progress, setProgress] = useState(0);
	const [paused, setPaused] = useState(prefersReducedMotion);
	const count = slides.length;

	useEffect(() => {
		if (paused || count < 2) return;
		const timer = window.setInterval(() => {
			setProgress((value) => {
				const next = value + TICK_MS / SLIDE_MS;
				if (next >= 1) {
					setIndex((i) => (i + 1) % count);
					return 0;
				}
				return next;
			});
		}, TICK_MS);
		return () => window.clearInterval(timer);
	}, [paused, count]);

	if (count === 0) return null;
	const slide = slides[Math.min(index, count - 1)];
	const tone = TONES[slide.tone];
	const go = (delta: number) => {
		setIndex((i) => (i + delta + count) % count);
		setProgress(0);
	};

	return (
		<section
			aria-roledescription="carousel"
			aria-label={m.recap_label()}
			className="relative min-h-[26rem] overflow-hidden rounded-[calc(var(--radius)*2.2)] transition-colors duration-500"
			style={{ background: tone.bg, color: tone.fg }}
		>
			<div className="absolute inset-x-6 top-5 z-10 flex gap-1.5">
				{slides.map((item, i) => (
					<span
						key={item.kicker}
						className="h-1 flex-1 overflow-hidden rounded-full"
						style={{
							background: `color-mix(in oklab, ${tone.fg} 25%, transparent)`,
						}}
					>
						<span
							className="block h-full"
							style={{
								width: `${i < index ? 100 : i === index ? progress * 100 : 0}%`,
								background: tone.fg,
							}}
						/>
					</span>
				))}
			</div>
			<p className="absolute inset-x-6 top-9 z-10 text-sm font-semibold">
				{m.recap_position({ position: index + 1, count })}
			</p>

			{/* biome-ignore lint/a11y/useSemanticElements: a carousel slide is a group (WAI-ARIA carousel pattern), not a form fieldset */}
			<div
				key={index}
				role="group"
				aria-live={paused ? "polite" : "off"}
				aria-roledescription="slide"
				className="flex min-h-[26rem] flex-col gap-3.5 px-8 pt-20 pb-24"
			>
				<span className="rise-in text-xs font-bold tracking-[0.08em] uppercase">
					{slide.kicker}
				</span>
				<p
					className="rise-in font-display text-[clamp(2.25rem,5vw,3.75rem)] leading-none font-bold tracking-[-0.045em]"
					style={{ "--i": 1 } as CSSProperties}
				>
					{slide.headline}
				</p>
				<p
					className="rise-in max-w-[34rem] text-[1.0625rem] leading-relaxed"
					style={{ "--i": 2 } as CSSProperties}
				>
					{slide.body}
				</p>
			</div>

			<div className="absolute right-5 bottom-5 z-10 flex gap-2">
				{[
					{
						label: m.recap_previous(),
						icon: <ChevronLeft />,
						onClick: () => go(-1),
					},
					{
						label: paused ? m.recap_play() : m.recap_pause(),
						icon: paused ? <Play /> : <Pause />,
						onClick: () => setPaused((p) => !p),
					},
					{
						label: m.recap_next(),
						icon: <ChevronRight />,
						onClick: () => go(1),
					},
				].map((button) => (
					<button
						key={button.label}
						type="button"
						aria-label={button.label}
						onClick={button.onClick}
						className="grid size-12 place-items-center rounded-full border-[1.5px] transition-colors [&_svg]:size-5"
						style={{ borderColor: tone.fg }}
					>
						{button.icon}
					</button>
				))}
			</div>
		</section>
	);
}
