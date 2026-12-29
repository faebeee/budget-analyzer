import { useNavigate } from "@tanstack/react-router";
import { FileUp } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { isCsvFile, setPendingImport } from "#/lib/pending-import";
import { m } from "#/paraglide/messages";

function hasFiles(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes("Files") ?? false;
}

/**
 * Drop a bank CSV anywhere on the window to import it: the import page
 * opens with the file and previews it right away. While the database is
 * locked, that happens once it is unlocked.
 */
export function CsvDropZone({ locked }: { locked: boolean }) {
	const navigate = useNavigate();
	const [dragging, setDragging] = useState(false);

	const onDrop = useEffectEvent((file: File | undefined) => {
		if (!file) return;
		if (!isCsvFile(file)) {
			toast.error(m.import_drop_not_csv({ name: file.name }));
			return;
		}
		setPendingImport(file);
		navigate({ to: "/import" });
		if (locked) {
			toast.info(m.import_drop_locked({ name: file.name }), {
				duration: 10_000,
			});
		}
	});

	useEffect(() => {
		// dragenter/dragleave fire for every child element crossed, so count.
		let depth = 0;
		const enter = (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			depth += 1;
			setDragging(true);
		};
		const over = (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
		};
		const leave = (event: DragEvent) => {
			if (!hasFiles(event)) return;
			depth = Math.max(0, depth - 1);
			if (depth === 0) setDragging(false);
		};
		const drop = (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			depth = 0;
			setDragging(false);
			onDrop(event.dataTransfer?.files[0]);
		};
		window.addEventListener("dragenter", enter);
		window.addEventListener("dragover", over);
		window.addEventListener("dragleave", leave);
		window.addEventListener("drop", drop);
		return () => {
			window.removeEventListener("dragenter", enter);
			window.removeEventListener("dragover", over);
			window.removeEventListener("dragleave", leave);
			window.removeEventListener("drop", drop);
		};
	}, []);

	if (!dragging) return null;
	return (
		<div
			aria-hidden="true"
			className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/70 p-6 backdrop-blur-sm"
		>
			<div className="deck-in flex flex-col items-center gap-3 rounded-[calc(var(--radius)*2.2)] border-2 border-dashed border-primary bg-card px-12 py-10 text-center shadow-xl">
				<span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground">
					<FileUp className="size-7" />
				</span>
				<p className="font-display text-xl font-bold tracking-[-0.02em]">
					{m.import_drop_title()}
				</p>
				<p className="text-sm text-muted-foreground">{m.import_drop_body()}</p>
			</div>
		</div>
	);
}
