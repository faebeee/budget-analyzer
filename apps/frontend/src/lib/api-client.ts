const API_BASE_URL =
	import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3010";

export class ApiError extends Error {
	status: number;

	constructor(status: number, message: string) {
		super(message);
		this.status = status;
		this.name = "ApiError";
	}
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
	const isFormData = init?.body instanceof FormData;

	const response = await fetch(`${API_BASE_URL}${path}`, {
		...init,
		headers: {
			...(isFormData ? {} : { "Content-Type": "application/json" }),
			...init?.headers,
		},
	});

	if (!response.ok) {
		const body = await response.json().catch(() => null);
		const message =
			(Array.isArray(body?.message)
				? body.message.join(", ")
				: body?.message) ?? response.statusText;
		throw new ApiError(response.status, message);
	}

	if (response.status === 204) {
		return undefined as T;
	}

	return response.json() as Promise<T>;
}

export const apiClient = {
	get: <T>(path: string) => request<T>(path),
	post: <T>(path: string, body: unknown) =>
		request<T>(path, { method: "POST", body: JSON.stringify(body) }),
	postForm: <T>(path: string, body: FormData) =>
		request<T>(path, { method: "POST", body }),
	patch: <T>(path: string, body: unknown) =>
		request<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
	delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};
