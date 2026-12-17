/**
 * A CSV file dropped onto the window, handed to the import page. Files can't
 * travel in a URL, so it waits here until the page takes it.
 */
let pending: File | null = null;
const listeners = new Set<() => void>();

export function setPendingImport(file: File) {
	pending = file;
	for (const listener of listeners) listener();
}

/** Returns the waiting file, if any, and clears it. */
export function takePendingImport(): File | null {
	const file = pending;
	pending = null;
	return file;
}

export function subscribePendingImport(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function isCsvFile(file: File): boolean {
	return /\.(csv|txt)$/i.test(file.name) || file.type === "text/csv";
}
