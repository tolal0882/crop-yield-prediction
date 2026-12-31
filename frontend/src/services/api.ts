export type RecordRow = { id: number; [key: string]: unknown };
export type User = {
  id: number;
  name: string;
  email: string;
  role: string;
  permissions: string[];
  demo: boolean;
};
export type Filters = Record<string, string>;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function queryString(filters: Filters) {
  const entries = Object.entries(filters).filter(([, value]) => value !== "");
  return entries.length ? "?" + new URLSearchParams(entries).toString() : "";
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch("/api/v1" + path, {
    credentials: "same-origin",
    ...options,
    headers:
      options?.body instanceof FormData
        ? options.headers
        : { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const message = Array.isArray(error.detail)
      ? error.detail
          .map(
            (entry: { loc: string[]; msg: string }) =>
              entry.loc.slice(1).join(".") + " " + entry.msg,
          )
          .join(", ")
      : error.detail;
    throw new ApiError(
      message || "The service is unavailable. Try again shortly.",
      response.status,
    );
  }
  return response.status === 204 ? (undefined as T) : await response.json();
}

export const post = <T>(path: string, body?: unknown) =>
  api<T>(path, {
    method: "POST",
    body:
      body === undefined || body instanceof FormData
        ? body
        : JSON.stringify(body),
  });
