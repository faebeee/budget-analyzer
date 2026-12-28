/**
 * Problem reports for GitHub issues. The app only opens the prefilled "new
 * issue" page in the browser; the user submits it there.
 *
 * Issues are public, so a report never contains an error's message: messages
 * can include file paths, dates or imported values. Only what is known to be
 * harmless goes in, such as the kind of error and the place in the code.
 */
import { useSyncExternalStore } from "react";
import { ApiError, type ApiErrorKind } from "#/lib/api-client";

const NEW_ISSUE_URL = "https://github.com/faebeee/budget-analyzer/issues/new";
/** GitHub refuses addresses over about 8000 characters. */
const MAX_URL_LENGTH = 7500;
const MAX_FRAMES = 8;
export const MAX_DESCRIPTION_LENGTH = 1500;

export interface Problem {
	title: string;
	/** The app version it happened in, if that may not be the current one. */
	version?: string;
	error?: string;
	/** The page, without ids. */
	page?: string;
	/** Places in the code, innermost first. */
	location: string[];
}

export interface SystemInfo {
	version: string;
	os: string;
	arch: string;
	webview: string | null;
}

/** Failures that are nobody's mistake but the app's (or the disk's). */
const UNEXPECTED_KINDS: ApiErrorKind[] = [
	"database",
	"keychain",
	"io",
	"other",
];

/** Whether an error is worth a report, unlike e.g. a wrong password. */
export function isUnexpected(error: unknown): boolean {
	return !(error instanceof ApiError) || UNEXPECTED_KINDS.includes(error.kind);
}

/** `/category/12` → `/category/:id` */
function currentPage(): string {
	return window.location.pathname
		.split("/")
		.map((part) => (/^[a-z-]*$/.test(part) ? part : ":id"))
		.join("/");
}

function errorType(error: unknown): string {
	if (error instanceof ApiError) {
		const detail = error.detail ? ` (${error.detail})` : "";
		const command = error.command ? ` in ${error.command}` : "";
		return `${error.kind}${detail}${command}`;
	}
	// Anyone can set a name, so only accept what looks like one.
	return error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name)
		? error.name
		: "Unknown error";
}

/** The file, line and column of each stack entry, and nothing else of it. */
function codeLocations(error: unknown): string[] {
	if (!(error instanceof Error) || !error.stack) return [];
	// Chromium (Windows) puts the message in front of the stack.
	const stack = error.stack.replace(error.message, "");
	const places = stack.matchAll(
		/\/((?:assets|src|node_modules)\/[\w@./$-]+)(?:\?[\w=&.]*)?:(\d+):(\d+)/g,
	);
	return Array.from(places, ([, file, line, column]) =>
		[file, line, column].join(":"),
	).slice(0, MAX_FRAMES);
}

export function problemFromError(error: unknown, title = "Error"): Problem {
	const type = errorType(error);
	const page = currentPage();
	return {
		title: `${title}: ${type} on ${page}`,
		error: type,
		page,
		location: codeLocations(error),
	};
}

export function problemFromCrash(crash: {
	version: string;
	location: string;
}): Problem {
	return {
		title: `Crash in ${crash.location}`,
		version: crash.version,
		error: "Crash",
		location: [crash.location],
	};
}

/** Something the user noticed, without an error. */
export const USER_PROBLEM: Problem = { title: "Problem report", location: [] };

const OS_NAMES: Record<string, string> = {
	macos: "macOS",
	windows: "Windows",
	linux: "Linux",
};

/** The details in English, whatever language the app is in. */
export function reportDetails(
	problem: Problem,
	system: SystemInfo | undefined,
): string {
	const lines = [
		`- App version: ${problem.version ?? system?.version ?? "unknown"}`,
	];
	if (system) {
		const webview = system.webview ? `, web view ${system.webview}` : "";
		const os = OS_NAMES[system.os] ?? system.os;
		lines.push(`- System: ${os} (${system.arch})${webview}`);
	}
	if (problem.error) lines.push(`- Error: ${problem.error}`);
	if (problem.page) lines.push(`- Page: ${problem.page}`);
	if (problem.location.length > 0) {
		lines.push("- Where:", ...problem.location.map((place) => `  - ${place}`));
	}
	return lines.join("\n");
}

/** The address of GitHub's "new issue" page, filled in with the report. */
export function issueUrl(
	problem: Problem,
	details: string,
	description: string,
): string {
	const build = (text: string) =>
		`${NEW_ISSUE_URL}?${new URLSearchParams({
			title: problem.title,
			body: `### What happened\n\n${text || "_Not described_"}\n\n### Details\n\n${details}\n`,
		})}`;
	// Characters outside ASCII take several times their length.
	let text = Array.from(description.trim());
	while (build(text.join("")).length > MAX_URL_LENGTH && text.length > 0) {
		text = text.slice(0, Math.floor(text.length * 0.9));
	}
	return build(text.join(""));
}

let current: Problem | null = null;
const listeners = new Set<() => void>();

/** Opens the report dialog for a problem, or closes it. */
export function showReport(problem: Problem | null) {
	current = problem;
	for (const listener of listeners) listener();
}

export function useShownProblem(): Problem | null {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => current,
	);
}
