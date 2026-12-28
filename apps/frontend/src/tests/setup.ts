import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

configure({ asyncUtilTimeout: 5_000 });

// The TanStack developer tools don't run in jsdom.
vi.mock("@tanstack/react-devtools", () => ({ TanStackDevtools: () => null }));

// Browser features the app uses and jsdom lacks.
class ResizeObserverStub implements ResizeObserver {
	observe() {}
	unobserve() {}
	disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);
window.matchMedia = (query) =>
	({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
	}) as unknown as MediaQueryList;
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => {};

afterEach(() => {
	cleanup();
	localStorage.clear();
});
