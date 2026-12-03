// The one place the web app talks to jot-api. Types come from src/api/schema.d.ts, which is
// generated from the pinned contract (`npm run gen:api`, ref in CONTRACT_REF).
import type { components, paths } from "./schema";

type Schemas = components["schemas"];
export type User = Schemas["User"];
export type Credentials = Schemas["Credentials"];
export type Note = Schemas["Note"];
export type NoteSummary = Schemas["NoteSummary"];
export type NoteCreate = Schemas["NoteCreate"];
export type NoteUpdate = Schemas["NoteUpdate"];
export type ErrorBody = Schemas["Error"];
export type ErrorCode = ErrorBody["error"]["code"];

// A Record keyed by ErrorCode, so tsc fails here when the contract adds or drops a code.
const ERROR_CODES: Record<ErrorCode, true> = {
  validation_failed: true,
  email_taken: true,
  invalid_credentials: true,
  unauthenticated: true,
  not_found: true,
  forbidden_origin: true,
  internal_error: true,
};

/** Shown for any 5xx or network failure; raw server text is never put in front of the user. */
export const GENERIC_ERROR_MESSAGE = "Something went wrong. Please try again.";

/**
 * A non-2xx response. `code`, `message` and `fields` come from the contract `Error` body;
 * when the body is not that shape (say a proxy's 502 page), `code` is null.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | null;
  readonly fields: Record<string, string>;

  constructor(
    status: number,
    code: ErrorCode | null,
    message: string,
    fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type Method = "get" | "post" | "put";

// Contract paths that define `M`, e.g. PathsWith<"put"> = "/notes/{id}".
type PathsWith<M extends Method> = {
  [K in keyof paths]: paths[K][M] extends { responses: unknown } ? K : never;
}[keyof paths];

// "/notes/{id}" -> `/notes/${string}`, so callers pass real ids.
type Concrete<P extends string> = P extends `${infer A}{${string}}${infer B}`
  ? `${A}${string}${Concrete<B>}`
  : P;

type KeyFor<S extends string, M extends Method> = {
  [K in PathsWith<M>]: S extends Concrete<K> ? K : never;
}[PathsWith<M>];

type Operation<S extends string, M extends Method> = paths[KeyFor<S, M>][M];

type SuccessBody<O> = O extends { responses: infer R }
  ? {
      [C in keyof R]: C extends 200 | 201
        ? R[C] extends { content: { "application/json": infer B } }
          ? B
          : never
        : C extends 204
          ? undefined
          : never;
    }[keyof R]
  : never;

type RequestBody<O> = O extends {
  requestBody: { content: { "application/json": infer B } };
}
  ? B
  : undefined;

type BodyArgs<O> =
  RequestBody<O> extends undefined ? [] : [body: RequestBody<O>];

const API_BASE_PATH = "/api";

async function request<T>(
  method: Uppercase<Method>,
  path: string,
  body?: unknown,
): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  // The contract requires a JSON content type on every state-changing request, body or not.
  if (method !== "GET") headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetch(API_BASE_PATH + path, {
      method,
      headers,
      credentials: "same-origin",
      // jot-api's guard refuses a state-changing request without a JSON body, so send {} when the
      // contract defines none (logout).
      body:
        method === "GET"
          ? undefined
          : JSON.stringify(body === undefined ? {} : body),
    });
  } catch {
    // Offline, DNS, connection reset: no response at all.
    throw new ApiError(0, null, GENERIC_ERROR_MESSAGE);
  }

  if (!response.ok) throw await toApiError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function toApiError(response: Response): Promise<ApiError> {
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    parsed = undefined;
  }
  const serverFailure = response.status >= 500;
  if (isErrorBody(parsed)) {
    const { code, message, fields } = parsed.error;
    return new ApiError(
      response.status,
      code,
      serverFailure || code === "internal_error"
        ? GENERIC_ERROR_MESSAGE
        : message,
      fields ?? {},
    );
  }
  return new ApiError(
    response.status,
    null,
    serverFailure
      ? GENERIC_ERROR_MESSAGE
      : `Request failed with status ${response.status}`,
  );
}

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const error = (value as { error?: unknown }).error;
  if (typeof error !== "object" || error === null) return false;
  const { code, message, fields } = error as Record<string, unknown>;
  return (
    typeof code === "string" &&
    Object.hasOwn(ERROR_CODES, code) &&
    typeof message === "string" &&
    (fields === undefined || isStringRecord(fields))
  );
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}

/**
 * Typed calls against the contract. Paths are relative to `/api`, e.g.
 * `api.get("/me")` or `api.put(`/notes/${id}`, { title, body, version })`.
 * Rejects with ApiError on a non-2xx response.
 */
export const api = {
  get<S extends Concrete<PathsWith<"get">>>(
    path: S,
  ): Promise<SuccessBody<Operation<S, "get">>> {
    return request("GET", path);
  },
  post<S extends Concrete<PathsWith<"post">>>(
    path: S,
    ...[body]: BodyArgs<Operation<S, "post">>
  ): Promise<SuccessBody<Operation<S, "post">>> {
    return request("POST", path, body);
  },
  put<S extends Concrete<PathsWith<"put">>>(
    path: S,
    ...[body]: BodyArgs<Operation<S, "put">>
  ): Promise<SuccessBody<Operation<S, "put">>> {
    return request("PUT", path, body);
  },
};
