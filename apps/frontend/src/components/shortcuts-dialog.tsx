import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "#/components/ui/dialog";
import { ALT, SHORTCUTS, shortcutKeys } from "#/lib/commands";
import { m } from "#/paraglide/messages";

function Keys({ keys }: { keys: string[] }) {
	if (keys.length === 0) return null;
	return (
		<span className="flex shrink-0 gap-1">
			{keys.map((key) => (
				<kbd
					key={key}
					className="font-figures grid min-w-7 place-items-center rounded-md border bg-muted px-1.5 py-0.5 text-xs"
				>
					{key}
				</kbd>
			))}
		</span>
	);
}

function Row({ label, keys }: { label: string; keys: string[] }) {
	return (
		<li className="flex min-h-9 items-center justify-between gap-4 text-sm">
			<span>{label}</span>
			<Keys keys={keys} />
		</li>
	);
}

/** Every keyboard shortcut, grouped by where it works. */
export function ShortcutsDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
				<DialogHeader>
					<DialogTitle>{m.shortcut_help()}</DialogTitle>
					<DialogDescription>{m.shortcut_help_subtitle()}</DialogDescription>
				</DialogHeader>
				<div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
					<section>
						<h3 className="mb-1 text-sm font-semibold">
							{m.shortcut_group_everywhere()}
						</h3>
						<ul>
							{SHORTCUTS.map((shortcut) => (
								<Row
									key={shortcut.command}
									label={shortcut.label()}
									keys={shortcutKeys(shortcut)}
								/>
							))}
						</ul>
					</section>
					<div className="flex flex-col gap-6">
						<section>
							<h3 className="mb-1 text-sm font-semibold">
								{m.shortcut_group_periods()}
							</h3>
							<ul>
								<Row label={m.period_previous()} keys={[ALT, "←"]} />
								<Row label={m.period_next()} keys={[ALT, "→"]} />
							</ul>
						</section>
						<section>
							<h3 className="mb-1 text-sm font-semibold">
								{m.shortcut_group_sort()}
							</h3>
							<ul>
								<Row
									label={m.shortcut_sort_pick()}
									keys={["1", "2", "3", "4"]}
								/>
								<Row label={m.shortcut_sort_save()} keys={["↵"]} />
								<Row label={m.sort_skip()} keys={["S"]} />
							</ul>
						</section>
						<section>
							<h3 className="mb-1 text-sm font-semibold">
								{m.shortcut_group_other()}
							</h3>
							<ul>
								<Row label={m.shortcut_help()} keys={["?"]} />
								<Row label={m.shortcut_drop()} keys={[]} />
							</ul>
						</section>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
