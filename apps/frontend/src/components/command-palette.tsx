import { useNavigate } from "@tanstack/react-router";
import {
	ArrowRight,
	CalendarRange,
	Database,
	FolderUp,
	Keyboard,
	LayoutGrid,
	Lightbulb,
	List,
	Lock,
	LogOut,
	type LucideIcon,
	Plus,
	Repeat,
	Search,
	Settings,
	Shapes,
	Target,
	Upload,
} from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useId, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { useTransactionSearch } from "#/hooks/use-transactions";
import { useIsDemo } from "#/hooks/use-vault";
import {
	type CommandId,
	runCommand,
	shortcutFor,
	shortcutKeys,
} from "#/lib/commands";
import { formatCurrency } from "#/lib/format";
import { formatShortDate } from "#/lib/insights";
import { currentYear } from "#/lib/periods";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

const MIN_QUERY = 2;
const TRANSACTION_RESULTS = 6;

interface Item {
	id: string;
	group: "pages" | "actions" | "transactions";
	label: string;
	hint?: string;
	icon: LucideIcon;
	command?: CommandId;
	run: () => void;
}

function Keys({ keys }: { keys: string[] }) {
	return (
		<span className="ml-auto flex shrink-0 gap-1">
			{keys.map((key) => (
				<kbd
					key={key}
					className="font-figures grid min-w-6 place-items-center rounded-md border bg-muted px-1.5 text-xs text-muted-foreground"
				>
					{key}
				</kbd>
			))}
		</span>
	);
}

/**
 * ⌘K: jump to a page, run an action, or find a transaction by typing.
 * A combobox: focus stays in the field, arrows move the highlight.
 */
export function CommandPalette({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				showCloseButton={false}
				className="top-[18%] translate-y-0 gap-0 overflow-hidden rounded-[calc(var(--radius)*2.2)] p-0 sm:max-w-xl"
				aria-describedby={undefined}
			>
				<DialogTitle className="sr-only">{m.cmd_title()}</DialogTitle>
				{open && <PaletteBody close={() => onOpenChange(false)} />}
			</DialogContent>
		</Dialog>
	);
}

function PaletteBody({ close }: { close: () => void }) {
	const navigate = useNavigate();
	const isDemo = useIsDemo();
	const listId = useId();
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const deferred = useDeferredValue(query.trim());
	const searching = deferred.length >= MIN_QUERY;
	const { data: found } = useTransactionSearch(
		{ text: deferred, limit: TRANSACTION_RESULTS },
		searching,
	);

	const go = (command: CommandId) => () => runCommand(command);
	const all: Item[] = [
		{
			id: "overview",
			group: "pages",
			label: m.nav_overview(),
			icon: LayoutGrid,
			command: "go-overview",
			run: go("go-overview"),
		},
		{
			id: "transactions",
			group: "pages",
			label: m.nav_transactions(),
			icon: List,
			command: "go-transactions",
			run: go("go-transactions"),
		},
		{
			id: "categories",
			group: "pages",
			label: m.nav_categories(),
			icon: Shapes,
			command: "go-categories",
			run: go("go-categories"),
		},
		{
			id: "goals",
			group: "pages",
			label: m.nav_goals(),
			icon: Target,
			command: "go-goals",
			run: go("go-goals"),
		},
		{
			id: "insights",
			group: "pages",
			label: m.nav_insights(),
			icon: Lightbulb,
			command: "go-insights",
			run: go("go-insights"),
		},
		{
			id: "subscriptions",
			group: "pages",
			label: m.nav_subscriptions(),
			icon: Repeat,
			command: "go-subscriptions",
			run: go("go-subscriptions"),
		},
		{
			id: "search",
			group: "pages",
			label: m.nav_search(),
			icon: Search,
			command: "search",
			run: go("search"),
		},
		{
			id: "yearly",
			group: "pages",
			label: m.nav_analytics_yearly(),
			icon: CalendarRange,
			run: () =>
				navigate({ to: "/analytics/yearly", search: { year: currentYear() } }),
		},
		{
			id: "import",
			group: "pages",
			label: m.nav_import(),
			icon: Upload,
			command: "import",
			run: go("import"),
		},
		{
			id: "settings",
			group: "pages",
			label: m.nav_settings(),
			icon: Settings,
			command: "settings",
			run: go("settings"),
		},
		{
			id: "database",
			group: "pages",
			label: m.nav_database(),
			icon: Database,
			run: () => navigate({ to: "/settings/database" }),
		},
		{
			id: "new-transaction",
			group: "actions",
			label: m.shortcut_new_transaction(),
			icon: Plus,
			command: "new-transaction",
			run: go("new-transaction"),
		},
		{
			id: "new-goal",
			group: "actions",
			label: m.goals_add(),
			icon: Target,
			run: () => navigate({ to: "/goals", search: { new: true } }),
		},
		{
			id: "backup",
			group: "actions",
			label: m.shortcut_backup(),
			icon: FolderUp,
			command: "backup",
			run: go("backup"),
		},
		{
			id: "shortcuts",
			group: "actions",
			label: m.shortcut_help(),
			icon: Keyboard,
			command: "shortcuts",
			run: go("shortcuts"),
		},
		{
			id: "lock",
			group: "actions",
			label: isDemo ? m.demo_exit() : m.vault_lock(),
			icon: isDemo ? LogOut : Lock,
			command: "lock",
			run: go("lock"),
		},
	];

	const needle = query.trim().toLowerCase();
	const items: Item[] = all.filter(
		(item) => !needle || item.label.toLowerCase().includes(needle),
	);
	if (searching) {
		for (const t of found?.transactions ?? []) {
			items.push({
				id: `transaction-${t.id}`,
				group: "transactions",
				label: t.description,
				hint: `${formatShortDate(t.date)} · ${formatCurrency(t.amount)}`,
				icon: ArrowRight,
				run: () =>
					navigate({
						to: "/transactions",
						search: { month: t.date.slice(0, 7) },
					}),
			});
		}
		items.push({
			id: "search-all",
			group: "transactions",
			label: m.cmd_search_all({ query: query.trim() }),
			hint:
				found && found.total > TRANSACTION_RESULTS
					? m.cmd_search_count({ count: found.total })
					: undefined,
			icon: Search,
			run: () => navigate({ to: "/search", search: { q: query.trim() } }),
		});
	}
	const current = Math.min(active, Math.max(items.length - 1, 0));

	const choose = (item: Item | undefined) => {
		if (!item) return;
		close();
		item.run();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActive((current + 1) % Math.max(items.length, 1));
		} else if (event.key === "ArrowUp") {
			event.preventDefault();
			setActive(
				(current - 1 + Math.max(items.length, 1)) % Math.max(items.length, 1),
			);
		} else if (event.key === "Enter") {
			event.preventDefault();
			choose(items[current]);
		}
	};

	const groupLabel: Record<Item["group"], string> = {
		pages: m.cmd_group_pages(),
		actions: m.cmd_group_actions(),
		transactions: m.cmd_group_transactions(),
	};
	const optionId = (item: Item) => `${listId}-${item.id}`;

	return (
		<>
			<div className="flex items-center gap-3 border-b px-5">
				<Search
					className="size-5 shrink-0 text-muted-foreground"
					aria-hidden="true"
				/>
				<input
					role="combobox"
					aria-expanded="true"
					aria-controls={listId}
					aria-activedescendant={
						items[current] ? optionId(items[current]) : undefined
					}
					aria-autocomplete="list"
					aria-label={m.cmd_title()}
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						setActive(0);
					}}
					onKeyDown={onKeyDown}
					placeholder={m.cmd_placeholder()}
					className="min-h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
				/>
			</div>
			<div
				id={listId}
				role="listbox"
				aria-label={m.cmd_title()}
				className="max-h-[min(26rem,60vh)] overflow-y-auto p-2"
			>
				{items.length === 0 ? (
					<p className="px-3 py-6 text-center text-sm text-muted-foreground">
						{m.cmd_empty()}
					</p>
				) : (
					items.map((item, index) => {
						const shortcut = item.command && shortcutFor(item.command);
						const startsGroup =
							index === 0 || items[index - 1].group !== item.group;
						return (
							<div key={item.id} role="presentation">
								{startsGroup && (
									<p
										role="presentation"
										className="px-3 pt-3 pb-1.5 text-xs font-medium text-muted-foreground"
									>
										{groupLabel[item.group]}
									</p>
								)}
								<div
									id={optionId(item)}
									role="option"
									aria-selected={index === current}
									tabIndex={-1}
									onMouseMove={() => setActive(index)}
									onClick={() => choose(item)}
									onKeyDown={() => {}}
									className={cn(
										"flex min-h-11 cursor-default items-center gap-3 rounded-xl px-3 text-[0.9375rem]",
										index === current && "bg-muted",
									)}
								>
									<item.icon
										className="size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
									<span className="min-w-0 flex-1 truncate">{item.label}</span>
									{item.hint && (
										<span className="font-figures shrink-0 text-sm text-muted-foreground">
											{item.hint}
										</span>
									)}
									{shortcut && <Keys keys={shortcutKeys(shortcut)} />}
								</div>
							</div>
						);
					})
				)}
			</div>
		</>
	);
}
